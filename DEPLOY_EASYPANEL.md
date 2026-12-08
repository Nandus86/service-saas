# Guia de Deploy no Easypanel (ServiceSAAS)

Este guia descreve como publicar o **ServiceSAAS** no **Easypanel** com serviços gerenciados e SSL automático (Traefik), seguindo o mesmo padrão de produção dos seus outros projetos.

## Passo 1: Bancos e Storage no Easypanel

Dentro de um novo Project (ex.: `servicesaas-prod`), crie:
1. **PostgreSQL** (`servicesaas-postgres`) — anote a URL interna com prefixo `postgresql+asyncpg://`.
2. **Redis** (`servicesaas-redis`) — ex.: `redis://servicesaas-redis:6379`.
3. **MinIO** (`servicesaas-minio`) — configure usuário, senha e domínio (ex.: `storage.servicesaas.com.br`).

## Passo 2: Backend API (`servicesaas-backend`)

- **Source**: Repositório Git
- **Build Type**: `Dockerfile`
  - **Context**: `/backend`
  - **Dockerfile**: `/backend/Dockerfile`
- **Port**: `8000`
- **Domain**: `api.servicesaas.com.br`
- **Environment**:
  ```env
  APP_NAME=ServiceSAAS
  DATABASE_URL=postgresql+asyncpg://usuario:senha@servicesaas-postgres:5432/servicesaas_db
  REDIS_URL=redis://servicesaas-redis:6379
  MINIO_ENDPOINT=servicesaas-minio:9000
  MINIO_ACCESS_KEY=seu_usuario_minio
  MINIO_SECRET_KEY=sua_senha_minio
  MINIO_BUCKET=servicesaas-files
  MINIO_SECURE=false
  SECRET_KEY=troque-por-uma-chave-longa-e-aleatoria
  PUBLIC_APP_URL=https://app.servicesaas.com.br
  WHATSAPP_MOCK_MODE=false
  AUTO_SEED_DEMO=false
  ```

## Passo 3: Worker em Background (`servicesaas-worker`)

- Mesmo repositório e Dockerfile do backend (`/backend`).
- **Start Command**: `python run_worker.py`
- **Environment**: mesmas variáveis de `DATABASE_URL`, `REDIS_URL`, `MINIO_*`, `SECRET_KEY`, `WHATSAPP_MOCK_MODE=false`.

## Passo 4: Frontend Next.js PWA (`servicesaas-frontend`)

- **Build Type**: `Dockerfile`
  - **Context**: `/frontend`
  - **Dockerfile**: `/frontend/Dockerfile`
- **Build Args / Env**:
  ```env
  NEXT_PUBLIC_API_BASE=https://api.servicesaas.com.br
  ```
- **Port**: `3000`
- **Domain**: `app.servicesaas.com.br`

## Passo 5: Conectar o `whatsmeow-basileia`

1. No painel `/admin/whatsapp`, cadastre uma instância com:
   - **Provider**: `WHATSMEOW`
   - **Base URL**: URL do seu gateway `whatsmeow-basileia` (ex.: `https://zap.seudominio.com.br`)
   - **API Token**: token da instância no `whatsmeow-basileia`
   - **Webhook Secret**: segredo configurado para validar `X-Webhook-Signature`
2. No `whatsmeow-basileia`, aponte o webhook da instância para:
   `https://api.servicesaas.com.br/api/webhooks/whatsapp/whatsmeow/{instance_key}`
