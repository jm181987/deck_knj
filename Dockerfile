# Deck KNJ — imagen para Coolify (o cualquier Docker).
# Sin dependencias: solo Node y el código del repo.
FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=8766 \
    HOST=0.0.0.0 \
    DATA_DIR=/app/data \
    DECK_PUBLIC=1

WORKDIR /app

# Solo lo necesario para correr (sin tests, sin android/, sin docs).
COPY package.json ./
COPY src ./src
COPY public ./public
COPY config.example.json ./

# Datos persistentes (config.json + state.json): en Coolify montar un
# volumen persistente en /app/data para no perder pairing ni páginas.
RUN mkdir -p /app/data && chown -R node:node /app
VOLUME ["/app/data"]

USER node
EXPOSE 8766

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8766)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "src/agent.js"]
