"""WhatsApp Conversational State Machine (Onboarding, Offers, Confirmations, Punch Clock, Chat)."""
import logging
import re
from typing import Optional
from uuid import UUID

from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.security import normalize_phone
from app.database import utcnow
from app.models.job_assignment import AssignmentStatus, JobAssignment
from app.models.job_offer import JobOffer, OfferStatus
from app.models.job_order import JobOrder
from app.models.message import Message
from app.models.review import Review
from app.models.tenant import Tenant
from app.models.time_entry import TimeEntry, TimeEntrySource, TimeEntryType
from app.models.user import User, UserRole
from app.models.work_site import WorkSite
from app.models.worker import TenantWorker, TenantWorkerStatus, Worker
from app.models.workday_summary import WorkdaySummary
from app.redis_client import redis_client
from app.services import matching_service
from app.services.geofence_service import record_manual_overtime, record_time_entry
from app.whatsapp.base import IncomingWhatsAppMessage
from app.whatsapp.dispatcher import send_whatsapp_text

logger = logging.getLogger(__name__)

SPECIALTY_MAP = {
    "1": "PEDREIRO",
    "2": "SERVENTE",
    "3": "AZULEJISTA",
    "4": "ELETRICISTA",
    "5": "ENCANADOR",
    "6": "PINTOR",
    "7": "CARPINTEIRO",
    "8": "ARMADOR",
}


def _session_key(phone: str) -> str:
    return f"wa_session:{phone}"


async def _find_active_assignment(db: AsyncSession, worker_id: UUID) -> Optional[JobAssignment]:
    today = utcnow().date()
    res = await db.execute(
        select(JobAssignment)
        .join(JobOrder, JobAssignment.job_order_id == JobOrder.id)
        .where(
            and_(
                JobAssignment.worker_id == worker_id,
                JobAssignment.status.in_([AssignmentStatus.CONFIRMED, AssignmentStatus.IN_PROGRESS]),
                JobOrder.start_date <= today,
                JobOrder.end_date >= today,
            )
        )
        .order_by(JobAssignment.created_at.desc())
        .limit(1)
    )
    assignment = res.scalar_one_or_none()
    if assignment is not None:
        return assignment

    # Fallback: most recent confirmed/in_progress assignment
    res2 = await db.execute(
        select(JobAssignment)
        .where(
            JobAssignment.worker_id == worker_id,
            JobAssignment.status.in_([AssignmentStatus.CONFIRMED, AssignmentStatus.IN_PROGRESS]),
        )
        .order_by(JobAssignment.created_at.desc())
        .limit(1)
    )
    return res2.scalar_one_or_none()


async def _determine_next_punch_type(
    db: AsyncSession,
    assignment_id: UUID,
) -> TimeEntryType:
    today = utcnow().date()
    res = await db.execute(
        select(TimeEntry)
        .where(TimeEntry.assignment_id == assignment_id, TimeEntry.work_date == today)
        .order_by(TimeEntry.recorded_at.asc())
    )
    entries = res.scalars().all()
    types = [e.entry_type for e in entries]
    if TimeEntryType.CHECK_IN not in types:
        return TimeEntryType.CHECK_IN
    if TimeEntryType.BREAK_START not in types:
        return TimeEntryType.BREAK_START
    if TimeEntryType.BREAK_END not in types:
        return TimeEntryType.BREAK_END
    return TimeEntryType.CHECK_OUT


async def _parse_overtime_minutes(raw: str) -> Optional[int]:
    """Parse inputs like '2', '1.5', '1,5', '1h30', '2h', '90m' into minutes (1..720)."""
    s = raw.strip().lower().replace(",", ".")
    m_hm = re.fullmatch(r"(\d+)\s*h\s*(\d{1,2})?\s*m?", s)
    if m_hm:
        hours = int(m_hm.group(1))
        mins = int(m_hm.group(2) or 0)
        total = hours * 60 + mins
        return total if 1 <= total <= 720 else None
    m_min = re.fullmatch(r"(\d+)\s*(m|min|mins|minutos)", s)
    if m_min:
        total = int(m_min.group(1))
        return total if 1 <= total <= 720 else None
    m_num = re.fullmatch(r"(\d+(?:\.\d+)?)\s*(?:h|hs|hora|horas)?", s)
    if m_num:
        total = int(round(float(m_num.group(1)) * 60))
        return total if 1 <= total <= 720 else None
    return None


async def _list_supervisor_assignments(
    db: AsyncSession,
    staff_user: User,
    include_completed: bool = False,
) -> list[tuple[JobAssignment, Worker, JobOrder, WorkSite]]:
    statuses = [AssignmentStatus.CONFIRMED, AssignmentStatus.IN_PROGRESS]
    if include_completed:
        statuses.append(AssignmentStatus.COMPLETED)
    stmt = (
        select(JobAssignment, Worker, JobOrder, WorkSite)
        .join(Worker, JobAssignment.worker_id == Worker.id)
        .join(JobOrder, JobAssignment.job_order_id == JobOrder.id)
        .join(WorkSite, JobAssignment.work_site_id == WorkSite.id)
        .where(
            JobAssignment.status.in_(statuses),
        )
        .order_by(JobAssignment.created_at.desc())
        .limit(12)
    )
    if staff_user.tenant_id is not None:
        stmt = stmt.where(JobAssignment.tenant_id == staff_user.tenant_id)
    res = await db.execute(stmt)
    return list(res.all())


async def _handle_supervisor_message(
    db: AsyncSession,
    staff_user: User,
    phone: str,
    incoming: IncomingWhatsAppMessage,
    text_raw: str,
    text_upper: str,
) -> list[str]:
    """WhatsApp flows for Supervisor / Encarregado / Gestor (proxy punch, Uber review, overtime, team)."""
    replies: list[str] = []
    t_id = staff_user.tenant_id

    inbound_msg = Message(
        tenant_id=t_id,
        worker_id=None,
        sender_role="EMPLOYER",
        channel="WHATSAPP",
        direction="INBOUND",
        message_type=incoming.message_type,
        content=text_raw or f"[{incoming.message_type}]",
        media_url=incoming.media_url,
        external_id=incoming.external_id,
        metadata_json={
            "phone": phone,
            "staff_user_id": str(staff_user.id),
            **({"latitude": incoming.latitude, "longitude": incoming.longitude} if incoming.latitude is not None else {}),
        },
    )
    db.add(inbound_msg)
    await db.flush()

    async def reply(msg_text: str, assignment_id: Optional[UUID] = None) -> None:
        replies.append(msg_text)
        await send_whatsapp_text(
            db,
            phone=phone,
            text=msg_text,
            tenant_id=t_id,
            worker_id=None,
            assignment_id=assignment_id,
            sender_role="SYSTEM",
            metadata_json={"phone": phone, "staff_user_id": str(staff_user.id)},
        )

    session = await redis_client.get_json(_session_key(phone))

    if text_upper in ("CANCELAR", "SAIR", "RESET"):
        await redis_client.delete(_session_key(phone))
        await reply("Operação cancelada. Digite *MENU* para ver as opções do encarregado.")
        await db.commit()
        return replies

    # Active supervisor multi-step flows
    if session and session.get("flow") == "SUPERVISOR":
        step = session.get("step")

        if step == "SUP_PUNCH_SELECT":
            choices = session.get("choices", [])
            if not text_raw.isdigit() or not (1 <= int(text_raw) <= len(choices)):
                await reply(f"Escolha um número de *1 a {len(choices)}* (ou digite *CANCELAR*).")
                await db.commit()
                return replies
            picked = choices[int(text_raw) - 1]
            assign_id = UUID(picked["assignment_id"])
            next_type = await _determine_next_punch_type(db, assign_id)
            label_map = {
                TimeEntryType.CHECK_IN: "Entrada",
                TimeEntryType.BREAK_START: "Saída Almoço",
                TimeEntryType.BREAK_END: "Volta Almoço",
                TimeEntryType.CHECK_OUT: "Saída",
            }
            await redis_client.set_json(
                _session_key(phone),
                {
                    "flow": "SUPERVISOR",
                    "step": "SUP_PUNCH_TYPE",
                    "assignment_id": picked["assignment_id"],
                    "worker_name": picked["worker_name"],
                    "next_type": next_type.value,
                },
                ex=900,
            )
            await reply(
                f"👷 Trabalhador: *{picked['worker_name']}*\n"
                f"Qual ponto deseja registrar? (sugestão: *{label_map[next_type]}*)\n\n"
                "*1* - Entrada\n"
                "*2* - Saída Almoço\n"
                "*3* - Volta Almoço\n"
                "*4* - Saída\n"
                "_(ou envie sua localização GPS diretamente para registrar o próximo ponto)_",
                assignment_id=assign_id,
            )
            await db.commit()
            return replies

        if step == "SUP_PUNCH_TYPE":
            assign_id = UUID(session["assignment_id"])
            assign = (await db.execute(select(JobAssignment).where(JobAssignment.id == assign_id))).scalar_one_or_none()
            if assign is None:
                await redis_client.delete(_session_key(phone))
                await reply("Alocação não encontrada. Digite *MENU*.")
                await db.commit()
                return replies

            type_map = {
                "1": TimeEntryType.CHECK_IN,
                "ENTRADA": TimeEntryType.CHECK_IN,
                "2": TimeEntryType.BREAK_START,
                "ALMOCO": TimeEntryType.BREAK_START,
                "ALMOÇO": TimeEntryType.BREAK_START,
                "3": TimeEntryType.BREAK_END,
                "RETORNO": TimeEntryType.BREAK_END,
                "4": TimeEntryType.CHECK_OUT,
                "SAIDA": TimeEntryType.CHECK_OUT,
                "SAÍDA": TimeEntryType.CHECK_OUT,
            }
            label_map = {
                TimeEntryType.CHECK_IN: "ENTRADA",
                TimeEntryType.BREAK_START: "SAÍDA ALMOÇO",
                TimeEntryType.BREAK_END: "VOLTA ALMOÇO",
                TimeEntryType.CHECK_OUT: "SAÍDA",
            }
            if incoming.message_type == "location" and incoming.latitude is not None and incoming.longitude is not None:
                entry_type = TimeEntryType(session.get("next_type", TimeEntryType.CHECK_IN.value))
            else:
                entry_type = type_map.get(text_upper)
                if entry_type is None:
                    await reply("Responda de *1 a 4* ou envie sua localização GPS (ou *CANCELAR*).")
                    await db.commit()
                    return replies

            entry = await record_time_entry(
                db,
                assignment=assign,
                entry_type=entry_type,
                source=TimeEntrySource.WHATSAPP,
                lat=incoming.latitude,
                lon=incoming.longitude,
                recorded_by_staff_user=staff_user,
            )
            await redis_client.delete(_session_key(phone))
            dist_txt = f" ({int(entry.distance_meters)}m da obra)" if entry.distance_meters is not None else ""
            await reply(
                f"✅ *Ponto registrado pelo encarregado!*\n"
                f"👷 Trabalhador: *{session['worker_name']}*\n"
                f"⏱️ Tipo: *{label_map[entry_type]}* às *{entry.recorded_at.strftime('%H:%M')}*{dist_txt}\n"
                f"🧑‍💼 Responsável: {staff_user.full_name}",
                assignment_id=assign.id,
            )
            await db.commit()
            return replies

        if step == "SUP_REVIEW_SELECT":
            choices = session.get("choices", [])
            if not text_raw.isdigit() or not (1 <= int(text_raw) <= len(choices)):
                await reply(f"Escolha um número de *1 a {len(choices)}* (ou *CANCELAR*).")
                await db.commit()
                return replies
            picked = choices[int(text_raw) - 1]
            await redis_client.set_json(
                _session_key(phone),
                {
                    "flow": "SUPERVISOR",
                    "step": "SUP_REVIEW_RATING",
                    "assignment_id": picked["assignment_id"],
                    "worker_id": picked["worker_id"],
                    "worker_name": picked["worker_name"],
                },
                ex=900,
            )
            await reply(
                f"⭐ Qual a nota geral para *{picked['worker_name']}*? (qualidade, postura e pontualidade)\n"
                "Responda de *1 a 5*:"
            )
            await db.commit()
            return replies

        if step == "SUP_REVIEW_RATING":
            if not text_raw.isdigit() or not (1 <= int(text_raw) <= 5):
                await reply("Informe uma nota de *1 a 5* (ou *CANCELAR*).")
                await db.commit()
                return replies
            rating_val = int(text_raw)
            session["step"] = "SUP_REVIEW_COMMENT"
            session["rating"] = rating_val
            await redis_client.set_json(_session_key(phone), session, ex=900)
            if rating_val <= 3:
                await reply(
                    f"⚠️ Nota baixa (*{rating_val}/5*).\n"
                    "Digite o *motivo / explicação* da avaliação (obrigatório, mínimo 5 caracteres):"
                )
            else:
                await reply(
                    f"Ótimo (*{rating_val}/5*)! Deixe um comentário rápido sobre o desempenho ou digite *PULAR*:"
                )
            await db.commit()
            return replies

        if step == "SUP_REVIEW_COMMENT":
            rating_val = int(session["rating"])
            if rating_val <= 3:
                if text_upper == "PULAR" or len(text_raw) < 5:
                    await reply(
                        f"⚠️ Para nota *{rating_val}/5*, a explicação é *obrigatória* (mínimo 5 caracteres). Descreva o motivo:"
                    )
                    await db.commit()
                    return replies
                comment = text_raw
            else:
                comment = None if text_upper == "PULAR" else text_raw

            assign_id = UUID(session["assignment_id"])
            worker_id = UUID(session["worker_id"])
            review = Review(
                tenant_id=t_id,
                assignment_id=assign_id,
                reviewer_role=staff_user.role.value,
                reviewer_name=staff_user.full_name,
                worker_id=worker_id,
                rating=rating_val,
                behavior_rating=rating_val,
                punctuality_rating=rating_val,
                tags=[],
                comment=comment,
            )
            db.add(review)
            w = (await db.execute(select(Worker).where(Worker.id == worker_id))).scalar_one()
            old_count = w.rating_count or 0
            new_count = old_count + 1
            w.rating_avg = round(((w.rating_avg * old_count) + rating_val) / new_count, 2)
            w.rating_count = new_count
            w.punctuality_score = round(((w.punctuality_score * old_count) + (rating_val * 20.0)) / new_count, 1)

            await redis_client.delete(_session_key(phone))
            await reply(
                f"🌟 *Avaliação registrada para {w.full_name}!*\n"
                f"Nota enviada: *{rating_val}/5*\n"
                f"Nova média no ranking: *{w.rating_avg:.1f}★* ({w.rating_count} avaliação(ões))\n"
                f"Isso já influencia a seleção automática das próximas vagas!",
                assignment_id=assign_id,
            )
            await db.commit()
            return replies

        if step == "SUP_OT_SELECT":
            choices = session.get("choices", [])
            if not text_raw.isdigit() or not (1 <= int(text_raw) <= len(choices)):
                await reply(f"Escolha um número de *1 a {len(choices)}* (ou *CANCELAR*).")
                await db.commit()
                return replies
            picked = choices[int(text_raw) - 1]
            await redis_client.set_json(
                _session_key(phone),
                {
                    "flow": "SUPERVISOR",
                    "step": "SUP_OT_HOURS",
                    "assignment_id": picked["assignment_id"],
                    "worker_name": picked["worker_name"],
                },
                ex=900,
            )
            await reply(
                f"⏱️ Quantas *horas extras* para *{picked['worker_name']}* hoje?\n"
                "Exemplos: *2*, *1.5*, *1h30* ou *90m*"
            )
            await db.commit()
            return replies

        if step == "SUP_OT_HOURS":
            mins = await _parse_overtime_minutes(text_raw)
            if mins is None:
                await reply("Formato inválido. Digite ex: *2*, *1.5*, *1h30* ou *90m* (até 12h).")
                await db.commit()
                return replies
            assign_id = UUID(session["assignment_id"])
            assign = (await db.execute(select(JobAssignment).where(JobAssignment.id == assign_id))).scalar_one_or_none()
            if assign is None:
                await redis_client.delete(_session_key(phone))
                await reply("Alocação não encontrada. Digite *MENU*.")
                await db.commit()
                return replies
            summary = await record_manual_overtime(
                db,
                assignment=assign,
                work_date=utcnow().date(),
                overtime_minutes=mins,
                notes=f"Hora extra lançada via WhatsApp por {staff_user.full_name}",
            )
            await redis_client.delete(_session_key(phone))
            hrs_txt = f"{mins // 60}h{mins % 60:02d}"
            await reply(
                f"✅ *Hora extra contabilizada!*\n"
                f"👷 Trabalhador: *{session['worker_name']}*\n"
                f"⏱️ Extra: *{hrs_txt}* (+*R$ {summary.overtime_amount:.2f}*)\n"
                f"💰 Total do dia: *R$ {summary.total_amount:.2f}*",
                assignment_id=assign.id,
            )
            return replies

    # Trigger supervisor commands
    if text_upper in ("1", "PONTO", "BATER PONTO"):
        rows = await _list_supervisor_assignments(db, staff_user, include_completed=False)
        if not rows:
            await reply("Nenhum trabalhador ativo escalado nas obras no momento.")
            await db.commit()
            return replies
        choices = []
        lines = []
        label_short = {
            TimeEntryType.CHECK_IN: "Entrada",
            TimeEntryType.BREAK_START: "Saída Almoço",
            TimeEntryType.BREAK_END: "Volta Almoço",
            TimeEntryType.CHECK_OUT: "Saída",
        }
        for idx, (assign, w, job, site) in enumerate(rows, start=1):
            nxt = await _determine_next_punch_type(db, assign.id)
            choices.append({"assignment_id": str(assign.id), "worker_name": w.full_name})
            lines.append(f"*{idx}* - {w.full_name} ({site.name}) • Próx: {label_short[nxt]}")
        await redis_client.set_json(
            _session_key(phone),
            {"flow": "SUPERVISOR", "step": "SUP_PUNCH_SELECT", "choices": choices},
            ex=900,
        )
        await reply(
            "⏱️ *Registrar Ponto de Funcionário (sem celular)*\n"
            "Escolha o trabalhador:\n\n" + "\n".join(lines)
        )
        await db.commit()
        return replies

    if text_upper in ("2", "AVALIAR", "FEEDBACK", "NOTA"):
        rows = await _list_supervisor_assignments(db, staff_user, include_completed=True)
        if not rows:
            await reply("Nenhum trabalhador escalado ou concluído para avaliar ainda.")
            await db.commit()
            return replies
        choices = []
        lines = []
        for idx, (assign, w, job, site) in enumerate(rows, start=1):
            choices.append({
                "assignment_id": str(assign.id),
                "worker_id": str(w.id),
                "worker_name": w.full_name,
            })
            lines.append(f"*{idx}* - {w.full_name} — {job.title} ({w.rating_avg:.1f}★)")
        await redis_client.set_json(
            _session_key(phone),
            {"flow": "SUPERVISOR", "step": "SUP_REVIEW_SELECT", "choices": choices},
            ex=900,
        )
        await reply(
            "⭐ *Avaliar Trabalhador (tipo Uber)*\n"
            "Escolha quem deseja avaliar:\n\n" + "\n".join(lines)
        )
        await db.commit()
        return replies

    if text_upper in ("3", "EXTRA", "HORA EXTRA", "EXTRAS"):
        rows = await _list_supervisor_assignments(db, staff_user, include_completed=True)
        if not rows:
            await reply("Nenhum trabalhador escalado para lançar hora extra.")
            await db.commit()
            return replies
        choices = []
        lines = []
        for idx, (assign, w, job, site) in enumerate(rows, start=1):
            choices.append({"assignment_id": str(assign.id), "worker_name": w.full_name})
            lines.append(f"*{idx}* - {w.full_name} ({site.name})")
        await redis_client.set_json(
            _session_key(phone),
            {"flow": "SUPERVISOR", "step": "SUP_OT_SELECT", "choices": choices},
            ex=900,
        )
        await reply(
            "⏱️ *Lançar Hora Extra*\n"
            "Escolha o trabalhador:\n\n" + "\n".join(lines)
        )
        await db.commit()
        return replies

    if text_upper in ("4", "EQUIPE"):
        rows = await _list_supervisor_assignments(db, staff_user, include_completed=False)
        if not rows:
            await reply("Nenhum trabalhador ativo escalado hoje.")
        else:
            lines = [
                f"• *{w.full_name}* — {site.name} ({assign.status.value}) • {w.rating_avg:.1f}★"
                for assign, w, job, site in rows
            ]
            await reply("👷 *Equipe Escalada nas Obras:*\n\n" + "\n".join(lines))
        await db.commit()
        return replies

    await reply(
        f"👷 Olá, *{staff_user.full_name}*! Menu *Encarregado / Supervisor*:\n\n"
        "*1* ou *PONTO* — Bater ponto de funcionário (sem celular)\n"
        "*2* ou *AVALIAR* — Dar nota/feedback tipo Uber (exige motivo p/ nota ≤ 3)\n"
        "*3* ou *EXTRA* — Lançar hora extra de trabalhador\n"
        "*4* ou *EQUIPE* — Ver trabalhadores escalados na obra"
    )
    await db.commit()
    return replies


async def handle_incoming_message(
    db: AsyncSession,
    incoming: IncomingWhatsAppMessage,
    tenant_id: Optional[UUID] = None,
) -> list[str]:
    """Process an incoming WhatsApp message and return the list of reply texts sent."""
    phone = normalize_phone(incoming.phone)
    text_raw = (incoming.text or "").strip()
    text_upper = text_raw.upper()
    replies: list[str] = []

    worker_res = await db.execute(select(Worker).where(Worker.phone == phone))
    worker = worker_res.scalar_one_or_none()

    # Check if this WhatsApp belongs to a Supervisor / Encarregado / Employer / Tenant Admin
    if worker is None:
        staff_res = await db.execute(
            select(User)
            .where(
                User.phone == phone,
                User.is_active == True,
                User.role.in_([UserRole.SUPERVISOR, UserRole.EMPLOYER, UserRole.TENANT_ADMIN]),
            )
            .limit(1)
        )
        staff_user = staff_res.scalar_one_or_none()
        if staff_user is not None:
            return await _handle_supervisor_message(db, staff_user, phone, incoming, text_raw, text_upper)

    # Log inbound message
    inbound_msg = Message(
        tenant_id=tenant_id or (worker.origin_tenant_id if worker else None),
        worker_id=worker.id if worker else None,
        sender_role="WORKER",
        channel="WHATSAPP",
        direction="INBOUND",
        message_type=incoming.message_type,
        content=text_raw or f"[{incoming.message_type}]",
        media_url=incoming.media_url,
        external_id=incoming.external_id,
        metadata_json={
            "phone": phone,
            **({"latitude": incoming.latitude, "longitude": incoming.longitude} if incoming.latitude is not None else {}),
        },
    )
    db.add(inbound_msg)
    await db.flush()

    async def reply(msg_text: str, assignment_id: Optional[UUID] = None, t_id: Optional[UUID] = None) -> None:
        replies.append(msg_text)
        await send_whatsapp_text(
            db,
            phone=phone,
            text=msg_text,
            tenant_id=t_id or tenant_id,
            worker_id=worker.id if worker else None,
            assignment_id=assignment_id,
            sender_role="SYSTEM",
        )

    session = await redis_client.get_json(_session_key(phone))

    # Global cancel command
    if text_upper in ("CANCELAR", "SAIR", "RESET"):
        await redis_client.delete(_session_key(phone))
        await reply("Operação cancelada. Digite *MENU* para ver as opções.")
        await db.commit()
        return replies

    # 1. Onboarding flow if worker does not exist yet
    if worker is None:
        if session is None or session.get("flow") != "ONBOARDING":
            await redis_client.set_json(
                _session_key(phone),
                {"flow": "ONBOARDING", "step": "ASK_NAME", "tenant_id": str(tenant_id) if tenant_id else None, "data": {}},
                ex=3600,
            )
            await reply(
                "👋 Olá! Bem-vindo ao *ServiceSAAS*.\n"
                "Vamos fazer seu cadastro rápido em menos de 1 minuto.\n\n"
                "Qual é o seu *nome completo*?"
            )
            await db.commit()
            return replies

        step = session.get("step")
        data = session.get("data", {})

        if step == "ASK_NAME":
            if len(text_raw) < 2:
                await reply("Por favor, digite seu nome completo.")
                await db.commit()
                return replies
            data["full_name"] = text_raw
            session["step"] = "ASK_SPECIALTY"
            session["data"] = data
            await redis_client.set_json(_session_key(phone), session, ex=3600)
            await reply(
                f"Prazer, *{text_raw}*! Qual é a sua função principal?\n\n"
                "*1* - Pedreiro\n"
                "*2* - Servente / Ajudante\n"
                "*3* - Azulejista\n"
                "*4* - Eletricista\n"
                "*5* - Encanador\n"
                "*6* - Pintor\n"
                "*7* - Carpinteiro\n"
                "*8* - Armador"
            )
            await db.commit()
            return replies

        if step == "ASK_SPECIALTY":
            spec = SPECIALTY_MAP.get(text_upper) or (text_upper if len(text_upper) >= 3 else None)
            if not spec:
                await reply("Escolha um número de *1 a 8* ou digite sua especialidade.")
                await db.commit()
                return replies
            data["specialty"] = spec
            session["step"] = "ASK_CITY"
            session["data"] = data
            await redis_client.set_json(_session_key(phone), session, ex=3600)
            await reply("Em qual *cidade e bairro* você mora? (Ex: São Paulo - Mooca)")
            await db.commit()
            return replies

        if step == "ASK_CITY":
            parts = [p.strip() for p in text_raw.split("-", 1)]
            data["city"] = parts[0]
            data["neighborhood"] = parts[1] if len(parts) > 1 else ""
            session["step"] = "ASK_RATE"
            session["data"] = data
            await redis_client.set_json(_session_key(phone), session, ex=3600)
            await reply("Qual o valor da sua *diária* (somente número, ex: 180)?")
            await db.commit()
            return replies

        if step == "ASK_RATE":
            cleaned = text_raw.replace("R$", "").replace(",", ".").strip()
            try:
                rate = float(cleaned)
            except ValueError:
                await reply("Digite apenas o valor numérico da diária, ex: *180*")
                await db.commit()
                return replies
            data["expected_daily_rate"] = rate
            session["step"] = "ASK_PRIVACY"
            session["data"] = data
            await redis_client.set_json(_session_key(phone), session, ex=3600)
            await reply(
                "Sobre a visibilidade do seu cadastro:\n"
                "*1* - Quero receber vagas de *todas* as empresas parceiras\n"
                "*2* - Cadastro *privado* (não aparecer para outras empresas)"
            )
            await db.commit()
            return replies

        if step == "ASK_PRIVACY":
            is_public = text_upper != "2"
            data["is_marketplace_visible"] = is_public
            session["step"] = "ASK_PIX"
            session["data"] = data
            await redis_client.set_json(_session_key(phone), session, ex=3600)
            await reply("Para finalizar, informe sua *chave PIX* (ou digite *PULAR*):")
            await db.commit()
            return replies

        if step == "ASK_PIX":
            pix = None if text_upper == "PULAR" else text_raw
            origin_tid = UUID(session["tenant_id"]) if session.get("tenant_id") else None
            if origin_tid is None:
                t_res = await db.execute(select(Tenant.id).where(Tenant.is_active == True).limit(1))
                origin_tid = t_res.scalar_one_or_none()

            new_worker = Worker(
                full_name=data["full_name"],
                phone=phone,
                specialties=[data["specialty"]],
                city=data.get("city"),
                neighborhood=data.get("neighborhood"),
                expected_daily_rate=data.get("expected_daily_rate", 150.0),
                pix_key=pix,
                is_marketplace_visible=data.get("is_marketplace_visible", True),
                origin_tenant_id=origin_tid,
            )
            db.add(new_worker)
            await db.flush()

            if origin_tid is not None:
                db.add(
                    TenantWorker(
                        tenant_id=origin_tid,
                        worker_id=new_worker.id,
                        status=TenantWorkerStatus.APPROVED,
                        is_exclusive_private=not new_worker.is_marketplace_visible,
                    )
                )

            db.add(
                User(
                    tenant_id=origin_tid,
                    worker_id=new_worker.id,
                    full_name=new_worker.full_name,
                    phone=phone,
                    role=UserRole.WORKER,
                    is_active=True,
                )
            )
            worker = new_worker
            await redis_client.delete(_session_key(phone))
            vis_txt = "público para empresas parceiras" if new_worker.is_marketplace_visible else "privado"
            await reply(
                f"🎉 Cadastro concluído, *{new_worker.full_name}*!\n"
                f"Função: *{data['specialty']}* | Perfil: *{vis_txt}*\n\n"
                "Assim que surgir um serviço compatível, enviaremos aqui!\n"
                "Comandos úteis: *MENU*, *PONTO*, *VAGAS*, *GANHOS*."
            )
            await db.commit()
            return replies

    # Worker is registered from here on
    # 2. Check punch clock flow (awaiting location or selfie)
    if session and session.get("flow") == "PUNCH":
        assignment_id = UUID(session["assignment_id"])
        assign_res = await db.execute(select(JobAssignment).where(JobAssignment.id == assignment_id))
        assignment = assign_res.scalar_one_or_none()
        if assignment is None:
            await redis_client.delete(_session_key(phone))
            await reply("Alocação não encontrada. Digite *MENU*.")
            await db.commit()
            return replies

        if session.get("step") == "AWAIT_LOCATION":
            if incoming.message_type == "location" and incoming.latitude is not None and incoming.longitude is not None:
                entry_type = TimeEntryType(session["entry_type"])
                entry = await record_time_entry(
                    db,
                    assignment=assignment,
                    entry_type=entry_type,
                    source=TimeEntrySource.WHATSAPP,
                    lat=incoming.latitude,
                    lon=incoming.longitude,
                    photo_url=incoming.media_url,
                )
                await redis_client.delete(_session_key(phone))
                dist_txt = f"{int(entry.distance_meters)}m da obra" if entry.distance_meters is not None else "sem GPS"
                status_txt = (
                    "✅ Validado automaticamente"
                    if entry.validation_status.value == "VALIDATED"
                    else f"⚠️ Aguardando aprovação do mestre ({entry.validation_reason})"
                )
                await reply(
                    f"⏱️ *Ponto registrado ({entry.entry_type.value})!*\n"
                    f"🕒 Horário: {entry.recorded_at.strftime('%H:%M')}\n"
                    f"📍 Distância: {dist_txt}\n"
                    f"{status_txt}",
                    assignment_id=assignment.id,
                    t_id=assignment.tenant_id,
                )
                await db.commit()
                return replies
            await reply("📍 Por favor, envie sua *Localização Atual* pelo clipe do WhatsApp (ou digite *CANCELAR*).")
            await db.commit()
            return replies

    # 3. Trigger Punch Clock flow
    if text_upper in ("PONTO", "ENTRADA", "ALMOCO", "ALMOÇO", "RETORNO", "SAIDA", "SAÍDA", "BATER PONTO"):
        assignment = await _find_active_assignment(db, worker.id)
        if assignment is None:
            await reply("Você não possui nenhuma obra ativa hoje para bater ponto.")
            await db.commit()
            return replies

        explicit_map = {
            "ENTRADA": TimeEntryType.CHECK_IN,
            "ALMOCO": TimeEntryType.BREAK_START,
            "ALMOÇO": TimeEntryType.BREAK_START,
            "RETORNO": TimeEntryType.BREAK_END,
            "SAIDA": TimeEntryType.CHECK_OUT,
            "SAÍDA": TimeEntryType.CHECK_OUT,
        }
        next_type = explicit_map.get(text_upper) or await _determine_next_punch_type(db, assignment.id)
        label_map = {
            TimeEntryType.CHECK_IN: "ENTRADA",
            TimeEntryType.BREAK_START: "SAÍDA PARA ALMOÇO",
            TimeEntryType.BREAK_END: "RETORNO DO ALMOÇO",
            TimeEntryType.CHECK_OUT: "SAÍDA DO EXPEDIENTE",
        }

        # If location was already attached in this same message
        if incoming.message_type == "location" and incoming.latitude is not None and incoming.longitude is not None:
            entry = await record_time_entry(
                db,
                assignment=assignment,
                entry_type=next_type,
                source=TimeEntrySource.WHATSAPP,
                lat=incoming.latitude,
                lon=incoming.longitude,
            )
            await reply(
                f"⏱️ *Ponto registrado ({label_map[next_type]})!* {entry.validation_reason or ''}",
                assignment_id=assignment.id,
                t_id=assignment.tenant_id,
            )
            await db.commit()
            return replies

        await redis_client.set_json(
            _session_key(phone),
            {
                "flow": "PUNCH",
                "step": "AWAIT_LOCATION",
                "assignment_id": str(assignment.id),
                "entry_type": next_type.value,
            },
            ex=900,
        )
        await reply(
            f"📍 Vamos registrar seu ponto de *{label_map[next_type]}*.\n"
            "Envie sua *Localização Atual* pelo WhatsApp agora!",
            assignment_id=assignment.id,
            t_id=assignment.tenant_id,
        )
        await db.commit()
        return replies

    # If user sends a bare location without typing PONTO first and has an active assignment
    if incoming.message_type == "location" and incoming.latitude is not None and incoming.longitude is not None:
        assignment = await _find_active_assignment(db, worker.id)
        if assignment is not None:
            next_type = await _determine_next_punch_type(db, assignment.id)
            entry = await record_time_entry(
                db,
                assignment=assignment,
                entry_type=next_type,
                source=TimeEntrySource.WHATSAPP,
                lat=incoming.latitude,
                lon=incoming.longitude,
            )
            await reply(
                f"⏱️ *Ponto registrado ({next_type.value})!* Distância: {int(entry.distance_meters or 0)}m ({entry.validation_status.value}).",
                assignment_id=assignment.id,
                t_id=assignment.tenant_id,
            )
            await db.commit()
            return replies

    # 4. Check pending JobOffer response (1 = Accept, 2 = Decline, 3 = Details)
    offer_res = await db.execute(
        select(JobOffer)
        .where(JobOffer.worker_id == worker.id, JobOffer.status == OfferStatus.SENT)
        .order_by(JobOffer.sent_at.desc())
        .limit(1)
    )
    pending_offer = offer_res.scalar_one_or_none()
    if pending_offer is not None and text_upper in ("1", "ACEITAR", "SIM", "2", "RECUSAR", "NAO", "NÃO", "3", "DETALHES"):
        if text_upper in ("1", "ACEITAR", "SIM"):
            _, assignment, msg = await matching_service.accept_offer(db, pending_offer.id, worker.id)
            if assignment is None:
                replies.append(msg)
            else:
                replies.append("Serviço confirmado!")
            return replies

        if text_upper in ("2", "RECUSAR", "NAO", "NÃO"):
            await matching_service.decline_offer(db, pending_offer.id, worker.id, reason="Recusado via WhatsApp")
            await reply("👍 Sem problemas! Vaga recusada. Avisaremos nas próximas oportunidades.", t_id=pending_offer.tenant_id)
            await db.commit()
            return replies

        if text_upper in ("3", "DETALHES"):
            job_res = await db.execute(select(JobOrder).where(JobOrder.id == pending_offer.job_order_id))
            job_order = job_res.scalar_one()
            site_res = await db.execute(select(WorkSite).where(WorkSite.id == job_order.work_site_id))
            site = site_res.scalar_one()
            await reply(
                f"📍 *Detalhes da Obra*\n"
                f"Obra: {site.name}\n"
                f"Endereço: {site.address}, {site.neighborhood or ''} - {site.city}\n"
                f"Referência: {site.reference_point or 'Não informada'}\n\n"
                "Responda *1* para Aceitar ou *2* para Recusar.",
                t_id=pending_offer.tenant_id,
            )
            await db.commit()
            return replies

    # 5. D-1 Confirmation
    if text_upper in ("CONFIRMAR", "IMPREVISTO"):
        assignment = await _find_active_assignment(db, worker.id)
        if assignment is not None:
            if text_upper == "CONFIRMAR":
                assignment.day_before_confirmed_at = utcnow()
                await reply("✅ Presença confirmada! Bom trabalho amanhã.", assignment_id=assignment.id, t_id=assignment.tenant_id)
                await db.commit()
                return replies
            await matching_service.cancel_assignment(db, assignment.id, reason="Imprevisto reportado via WhatsApp")
            await reply("⚠️ Presença cancelada. Obrigado por avisar com antecedência!", t_id=assignment.tenant_id)
            await db.commit()
            return replies

    # 6. Global commands: MENU, VAGAS, GANHOS
    if text_upper in ("MENU", "OI", "OLÁ", "OLA", "AJUDA"):
        await reply(
            f"👷 Olá, *{worker.full_name}*! Menu *ServiceSAAS*:\n\n"
            "• Digite *PONTO* para bater entrada, almoço ou saída\n"
            "• Digite *VAGAS* para ver suas ofertas e obras confirmadas\n"
            "• Digite *GANHOS* para ver seu saldo de diárias\n"
            "• Ou escreva qualquer mensagem para falar com o responsável da sua obra atual."
        )
        await db.commit()
        return replies

    if text_upper == "VAGAS":
        active_assign = await _find_active_assignment(db, worker.id)
        if active_assign:
            job_res = await db.execute(select(JobOrder).where(JobOrder.id == active_assign.job_order_id))
            job_order = job_res.scalar_one()
            site_res = await db.execute(select(WorkSite).where(WorkSite.id == active_assign.work_site_id))
            site = site_res.scalar_one()
            await reply(
                f"📋 *Obra Confirmada:*\n"
                f"• {job_order.title} — {site.name}\n"
                f"• Horário: {job_order.start_time.strftime('%H:%M')} às {job_order.end_time.strftime('%H:%M')}\n"
                f"• Valor: R$ {active_assign.agreed_rate:.2f}",
                assignment_id=active_assign.id,
                t_id=active_assign.tenant_id,
            )
        elif pending_offer:
            await reply("Você tem uma oferta pendente! Responda *1* para aceitar ou *2* para recusar.")
        else:
            await reply("Você não possui obras ativas ou convites pendentes no momento.")
        await db.commit()
        return replies

    if text_upper == "GANHOS":
        sum_res = await db.execute(
            select(WorkdaySummary).where(WorkdaySummary.worker_id == worker.id)
        )
        summaries = sum_res.scalars().all()
        total_paid = sum(s.total_amount for s in summaries if s.payment_status.value == "PAID")
        total_open = sum(s.total_amount for s in summaries if s.payment_status.value != "PAID")
        await reply(
            f"💰 *Resumo de Ganhos ({len(summaries)} dia(s)):*\n"
            f"• A receber: *R$ {total_open:.2f}*\n"
            f"• Já pago: *R$ {total_paid:.2f}*"
        )
        await db.commit()
        return replies

    # 7. Mediated chat bridge: attach inbound message to active assignment
    active_assign = await _find_active_assignment(db, worker.id)
    if active_assign is not None:
        inbound_msg.assignment_id = active_assign.id
        inbound_msg.tenant_id = active_assign.tenant_id
        await reply(
            "📨 Mensagem encaminhada ao responsável pela obra pelo sistema.",
            assignment_id=active_assign.id,
            t_id=active_assign.tenant_id,
        )
        await db.commit()
        return replies

    await reply("Não entendi. Digite *MENU* para ver as opções disponíveis.")
    await db.commit()
    return replies
