# ServiceSAAS — Gestão de Trabalhadores da Construção Civil

SaaS **multi-tenant** para conexão, agendamento, controle de jornada (ponto por GPS + selfie) e fechamento financeiro de trabalhadores da construção civil (**pedreiros, serventes, eletricistas, pintores, carpinteiros**), operando de forma integrada via **WhatsApp** (`whatsmeow-basileia` / UAZAPI ou Meta Cloud API) e **App Web + PWA (Next.js)**.

## Arquitetura

- **Backend**: Python 3.12+, FastAPI, SQLAlchemy 2.0 Async (`asyncpg` / `aiosqlite`), Alembic, Redis, MinIO (S3), ReportLab (PDF), PyJWT + bcrypt.
- **Worker Assíncrono**: `run_worker.py` com APScheduler (lembretes D-1 e H-1, alertas de atraso e esquecimento de saída, avanço automático de ondas de matching).
- **WhatsApp Engine**: Provider Adapter (`WhatsMeowAdapter`, `MetaCloudAdapter`, `MockWhatsAppAdapter`) + Máquina de Estados no Redis (onboarding, ofertas, confirmação D-1, ponto com localização e foto, chat mediado).
- **Frontend & App Próprio**: Next.js (App Router, React 19, TypeScript, Tailwind CSS v4, PWA instalável):
  - `/admin` — Painel do Empregador / Construtora / Mestre de Obras
  - `/worker` — App Mobile-First do Trabalhador (Ponto em 1 toque + Vagas + Ganhos + Privacidade)
  - `/superadmin` — Gestão Global de Tenants e Instâncias WhatsApp

## Subindo com Docker

```bash
cp .env.example .env
docker compose up -d --build
```

Serviços expostos:
- **Frontend / PWA**: `http://localhost:3015`
- **API FastAPI (Swagger)**: `http://localhost:8015/docs`
- **MinIO Console**: `http://localhost:9103`
- **PostgreSQL**: `localhost:5535` · **Redis**: `localhost:6482`

## Rodando Localmente (sem Docker)

### Backend
```bash
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
# Usa SQLite local automaticamente se DATABASE_URL não apontar para Postgres
uvicorn main:app --reload --port 8015
```

### Worker (opcional em outro terminal)
```bash
cd backend
python run_worker.py
```

### Frontend
```bash
cd frontend
npm install
npm run dev -- -p 3015
```

## Contas Demo (Auto-Seed)

Quando `AUTO_SEED_DEMO=true` e o banco estiver vazio, o startup cria:
- **SuperAdmin**: `superadmin@servicesaas.com.br` / `admin123`
- **Empregador (Construtora Horizonte)**: `gestor@horizonte.com.br` / `gestor123`
- **Mestre de Obras**: `mestre@horizonte.com.br` / `mestre123`
- **Empregador 2 (Obras Silva)**: `gestor@silva.com.br` / `gestor123`
- **Trabalhador Demo (Login OTP WhatsApp)**: telefone `5511999990001` (em modo mock o código OTP é exibido na resposta da API e no painel simulador)

## Testes Automatizados

```bash
cd backend
pytest -v
```
