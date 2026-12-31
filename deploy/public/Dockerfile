FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY video.cjs bot-arena.cjs lobby.cjs server.cjs accounts.cjs mail.cjs configure-mail.cjs moderation.cjs moderate.cjs account-security.cjs google-auth.cjs configure-google.cjs social.cjs verified-titles.cjs countries.json countries-LICENSE.txt ./
RUN mkdir -p /data && chown node:node /data && chmod 700 /data
USER node
ENV NODE_ENV=production
EXPOSE 4290
CMD ["node","server.cjs"]
