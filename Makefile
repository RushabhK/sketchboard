# All Python runs through the project's .venv (uv sync installs into it).
PY      := .venv/bin/python
UV      := uv
NPM     := npm --prefix frontend

.PHONY: help setup dev dev-ui dev-app build run test lint typecheck check package icon e2e screenshot clean

help:
	@echo "make setup     install Python (uv) + frontend (npm) dependencies"
	@echo "make dev       run the app against the Vite dev server (hot reload)"
	@echo "make build     build the frontend to frontend/dist"
	@echo "make run       run the app against the built frontend"
	@echo "make test      run pytest"
	@echo "make check     ruff + mypy + tsc + pytest"
	@echo "make package   build dist/Sketchboard.app and dist/Sketchboard.dmg"

setup:
	$(UV) sync --frozen
	$(NPM) ci

frontend/node_modules:
	$(NPM) ci

# Starts Vite in the background, waits for it, runs the app, stops Vite on exit.
dev: frontend/node_modules
	@$(NPM) run assets >/dev/null
	@cd frontend && (npx vite --logLevel warn & echo $$! > ../.vite.pid)
	@until curl -sf http://localhost:5173 >/dev/null; do sleep 0.3; done
	@SKETCHBOARD_DEV=1 $(PY) -m sketchboard.app --dev; \
	  status=$$?; kill `cat .vite.pid` 2>/dev/null; rm -f .vite.pid; exit $$status

dev-ui: frontend/node_modules
	$(NPM) run dev

dev-app:
	SKETCHBOARD_DEV=1 $(PY) -m sketchboard.app --dev

build: frontend/node_modules
	$(NPM) run build

run: build
	$(PY) -m sketchboard.app

test:
	$(PY) -m pytest -q

lint:
	$(PY) -m ruff check backend tests packaging
	$(PY) -m ruff format --check backend tests packaging

typecheck:
	$(PY) -m mypy
	$(NPM) run typecheck

check: lint typecheck test

# Release app + dmg. py2app runs from packaging/ (no pyproject.toml there, see setup.py).
package: build
	rm -rf build dist packaging/build packaging/dist
	mkdir -p build/staging && cp -R frontend/dist build/staging/frontend
	cd packaging && ../$(PY) setup.py py2app --dist-dir ../dist --bdist-base ../build/py2app >../build/py2app.log 2>&1 \
	  || { tail -40 ../build/py2app.log; exit 1; }
	./packaging/make_dmg.sh
	@echo "App: dist/Sketchboard.app"

icon:
	$(PY) packaging/make_icon.py

# End-to-end probes against the real app window (throwaway workspace + config).
e2e: build
	@for p in tests/e2e/m[0-9]*.js; do echo "== $$p"; ./scripts/e2e.sh $$p | grep -E "PROBE RESULT|ERROR"; done

# Regenerate the README screenshot (docs/images/sketchboard.png).
screenshot: build
	./scripts/screenshot.sh

clean:
	rm -rf build dist frontend/dist .mypy_cache .ruff_cache .pytest_cache
