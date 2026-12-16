from alembic import context
from app.database import engine
from schema import Base


def run(connection):
    context.configure(connection=connection, target_metadata=Base.metadata)
    with context.begin_transaction():
        context.run_migrations()


# A caller adopting an existing schema can stamp and upgrade atomically.
connection = context.config.attributes.get("connection")
if connection is None:
    with engine.connect() as connection:
        run(connection)
else:
    run(connection)
