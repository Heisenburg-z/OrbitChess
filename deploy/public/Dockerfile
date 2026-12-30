FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY lobby.cjs server.cjs ./
USER node
ENV NODE_ENV=production
EXPOSE 4290
CMD ["node","server.cjs"]
