"""Background Worker Entrypoint (APScheduler)."""
import asyncio
import logging

from apscheduler.schedulers.asyncio import AsyncIOScheduler

from app.database import Base, engine
from app.models import *  # noqa: F401, F403
from app.redis_client import redis_client
from app.worker.tasks import (
    check_missed_checkins,
    expire_and_advance_waves,
    send_day_before_reminders,
    send_hour_before_reminders,
)

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("servicesaas-worker")


async def main() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await redis_client.connect()

    scheduler = AsyncIOScheduler()
    scheduler.add_job(send_day_before_reminders, "interval", minutes=30, id="d1_reminders")
    scheduler.add_job(send_hour_before_reminders, "interval", minutes=10, id="h1_reminders")
    scheduler.add_job(expire_and_advance_waves, "interval", minutes=5, id="expire_waves")
    scheduler.add_job(check_missed_checkins, "interval", minutes=15, id="late_checkins")
    scheduler.start()

    logger.info("ServiceSAAS background worker started.")
    try:
        while True:
            await asyncio.sleep(60)
    except (KeyboardInterrupt, SystemExit):
        scheduler.shutdown()
        await redis_client.disconnect()


if __name__ == "__main__":
    asyncio.run(main())
