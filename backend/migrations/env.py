from alembic import context
from db import engine

with engine.begin() as conn:
    context.configure(connection=conn)
    context.run_migrations()
