# Tutoria — LiveKit voice agent worker.
#
# Same reasoning as the app's Dockerfile: the runtime version is pinned here so
# it stops being whatever the last machine had. 3.12 matches the interpreter the
# local .venv was built against.
#
# Build from the REPO ROOT so the context includes nothing but agent/:
#   docker build -f agent/Dockerfile -t tutoria-agent agent/

FROM python:3.12-slim

# livekit-agents[images] needs Pillow, which needs these to build/run its
# image codecs — without them screen-share vision fails at runtime, not install.
RUN apt-get update && apt-get install -y --no-install-recommends \
      build-essential libjpeg62-turbo-dev zlib1g-dev \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

# Never run as root.
RUN useradd --create-home --uid 1001 agent && chown -R agent:agent /app
USER agent

# Silero VAD and the turn detector download model weights on first use; doing it
# at build time keeps the first session from paying for it.
RUN python agent.py download-files || true

CMD ["python", "agent.py", "start"]
