"""Finance Service: closing adjustments, payment receipt, PDF & CSV exports."""
import csv
import io
from datetime import date
from typing import Optional
from uuid import UUID

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy import and_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import utcnow
from app.models.workday_summary import PaymentStatus, WorkdaySummary
from app.models.worker import Worker
from app.models.work_site import WorkSite
from app.whatsapp.dispatcher import send_whatsapp_text


async def mark_summaries_paid(
    db: AsyncSession,
    tenant_id: UUID,
    summary_ids: list[UUID],
    receipt_url: Optional[str] = None,
    notify_whatsapp: bool = True,
) -> list[WorkdaySummary]:
    res = await db.execute(
        select(WorkdaySummary).where(
            and_(
                WorkdaySummary.tenant_id == tenant_id,
                WorkdaySummary.id.in_(summary_ids),
            )
        )
    )
    summaries = res.scalars().all()
    now = utcnow()
    for s in summaries:
        s.payment_status = PaymentStatus.PAID
        s.paid_at = now
        if receipt_url:
            s.payment_receipt_url = receipt_url

    await db.flush()

    if notify_whatsapp and summaries:
        by_worker: dict[UUID, list[WorkdaySummary]] = {}
        for s in summaries:
            by_worker.setdefault(s.worker_id, []).append(s)

        for wid, items in by_worker.items():
            w_res = await db.execute(select(Worker).where(Worker.id == wid))
            w = w_res.scalar_one_or_none()
            if w:
                total = sum(i.total_amount for i in items)
                dates = ", ".join(i.work_date.strftime("%d/%m") for i in items)
                await send_whatsapp_text(
                    db,
                    phone=w.phone,
                    text=(
                        f"💸 *PAGAMENTO REALIZADO!*\n\n"
                        f"Dias: {dates}\n"
                        f"Valor total: *R$ {total:.2f}*\n"
                        f"Chave PIX: {w.pix_key or 'Conforme combinado'}"
                    ),
                    tenant_id=tenant_id,
                    worker_id=w.id,
                    sender_role="SYSTEM",
                )

    await db.commit()
    return summaries


def generate_timesheet_csv(rows: list[tuple[WorkdaySummary, Worker, WorkSite]]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf, delimiter=";")
    writer.writerow(
        [
            "Data",
            "Trabalhador",
            "Telefone",
            "Obra",
            "Entrada",
            "Saida",
            "Horas Trabalhadas (min)",
            "Atraso (min)",
            "Extras (min)",
            "Valor Base",
            "Extras",
            "Bonus",
            "Descontos",
            "Total",
            "Status Pagamento",
        ]
    )
    for summary, worker, site in rows:
        writer.writerow(
            [
                summary.work_date.strftime("%Y-%m-%d"),
                worker.full_name,
                worker.phone,
                site.name,
                summary.check_in_at.strftime("%H:%M") if summary.check_in_at else "-",
                summary.check_out_at.strftime("%H:%M") if summary.check_out_at else "-",
                summary.worked_minutes,
                summary.late_minutes,
                summary.overtime_minutes,
                f"{summary.base_amount:.2f}",
                f"{summary.overtime_amount:.2f}",
                f"{summary.bonus_amount:.2f}",
                f"{summary.deduction_amount:.2f}",
                f"{summary.total_amount:.2f}",
                summary.payment_status.value,
            ]
        )
    return buf.getvalue().encode("utf-8-sig")


def generate_timesheet_pdf(
    tenant_name: str,
    rows: list[tuple[WorkdaySummary, Worker, WorkSite]],
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, title="Relatório de Ponto e Fechamento")
    styles = getSampleStyleSheet()

    elements = []
    period_str = ""
    if start_date and end_date:
        period_str = f" ({start_date.strftime('%d/%m/%Y')} a {end_date.strftime('%d/%m/%Y')})"
    elements.append(Paragraph(f"<b>ServiceSAAS — {tenant_name}</b>", styles["Title"]))
    elements.append(Paragraph(f"Espelho de Ponto e Fechamento Financeiro{period_str}", styles["Normal"]))
    elements.append(Spacer(1, 14))

    table_data = [
        ["Data", "Trabalhador", "Obra", "Entrada", "Saída", "Horas", "Extras", "Total (R$)", "Status"]
    ]
    grand_total = 0.0
    for summary, worker, site in rows:
        hrs = f"{summary.worked_minutes // 60}h{summary.worked_minutes % 60:02d}"
        ot_str = (
            f"{summary.overtime_minutes // 60}h{summary.overtime_minutes % 60:02d} (R$ {summary.overtime_amount:.2f})"
            if (summary.overtime_minutes or 0) > 0
            else "-"
        )
        grand_total += float(summary.total_amount or 0.0)
        table_data.append(
            [
                summary.work_date.strftime("%d/%m/%Y"),
                worker.full_name[:20],
                site.name[:16],
                summary.check_in_at.strftime("%H:%M") if summary.check_in_at else "-",
                summary.check_out_at.strftime("%H:%M") if summary.check_out_at else "-",
                hrs,
                ot_str,
                f"R$ {summary.total_amount:.2f}",
                summary.payment_status.value,
            ]
        )

    table_data.append(["", "", "", "", "", "", "TOTAL:", f"R$ {grand_total:.2f}", ""])

    table = Table(table_data, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 7.5),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#fef3c7")),
                ("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"),
                ("ALIGN", (7, 1), (7, -1), "RIGHT"),
            ]
        )
    )
    elements.append(table)
    doc.build(elements)
    return buf.getvalue()
