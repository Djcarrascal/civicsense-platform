FROM node:24-trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends libatomic1 libgomp1 libvulkan1 ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-fund --no-audit
COPY src src
RUN mkdir -p /home/node/.qvac && chown node:node /home/node/.qvac
USER node
EXPOSE 11500
CMD ["node", "src/server.js"]
