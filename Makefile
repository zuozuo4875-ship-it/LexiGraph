PYTHON ?= python3
.PHONY: run lan check smoke rebuild browser
run:
	$(PYTHON) run.py
lan:
	$(PYTHON) run.py --lan
check:
	$(PYTHON) -B scripts/check.py
smoke:
	$(PYTHON) -B scripts/smoke.py
rebuild:
	$(PYTHON) -B source/rebuild.py --check
browser:
	$(PYTHON) -B tests/browser.py
