# Scoreline worker image: the model owner's code plus our worker package.
# Built from the REPO ROOT (see docker-compose.yml: context: .), because it
# needs both model/ and worker/.

# Python 3.13: the version the model owner trains with (his __pycache__ files
# are cpython-313), so the saved model files load exactly as on his machine.
FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# libgomp1: the OpenMP runtime XGBoost needs; the slim image doesn't include it.
RUN apt-get update \
 && apt-get install -y --no-install-recommends libgomp1 \
 && rm -rf /var/lib/apt/lists/*

# Install packages first, before copying code: Docker caches this layer, so
# changing a .py file doesn't reinstall everything.
# His requirements.txt pins exact versions of scikit-learn, xgboost, numpy and
# pandas. Those pins matter: .pkl model files only load reliably with the same
# library versions that saved them.
COPY model/requirements.txt model/requirements.txt
COPY worker/requirements.txt worker/requirements.txt
RUN pip install -r model/requirements.txt -r worker/requirements.txt

COPY model/ model/
COPY worker/ worker/

# Run as an unprivileged user. The fixture cache is the only folder it writes to.
RUN useradd --create-home --uid 1001 scoreline \
 && mkdir -p /app/model/cache \
 && chown scoreline /app/model/cache
USER scoreline

# MODEL_DIR: where the adapter finds his code and .pkl files.
# PYTHONPATH: lets "python -m scoreline_worker..." find our package.
ENV MODEL_DIR=/app/model \
    PYTHONPATH=/app/worker

CMD ["python", "-m", "scoreline_worker.main"]