# Isolated historical test reference

Frozen from commit `1c6ec8fcb7abe7a0b18194dd6750860b4b83c943` before deleting
backend/. `provenance.json` records original source hashes. `models.py` retains
SQLAlchemy mappings for all 28 tables with a local DeclarativeBase; `schemas.py`
retains five validation classes; `maintenance.py` retains only the functions
exercised by the existing daily comparison. Functions/classes are source excerpts;
imports are rewired locally. There is no auth, HTTP app, startup, default engine,
public router, bootstrap, scheduler loop or environment loading in this package.
Callers supply synthetic SQLite paths explicitly. Never use this as an application.

requirements.txt pins the versions already present in the development environment.
It is for CI/offline cross-language verification only. The snapshot and preparation
utilities themselves use Python's standard library; verification additionally uses
SQLAlchemy. Cryptography validates cross-language VAPID keys. Pydantic checks the
five original schemas; aiosqlite runs the captured async maintenance functions.
No FastAPI, Uvicorn, pydantic-settings, bcrypt or pywebpush dependency is retained.
The Docker allowlist excludes this entire directory from all production targets.

Sibling legacy-business-contracts.json and legacy-runtime-contracts.json are
read-only AST inventories captured before deletion by the original source audits.
Original sources and audit scripts remain recoverable from Git history. The Node
route test still checks every captured method/path/role/success status, with the
single documented 410 bulk-cleanup exception and the existing three secure aliases.
