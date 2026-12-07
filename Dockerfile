# Roptr: one container that serves the app and runs the online game rooms.
FROM node:22-alpine
WORKDIR /app
COPY server/package.json server/package-lock.json* server/
RUN cd server && npm install --omit=dev --no-audit --no-fund
COPY server/server.js server/accounts.js server/worlds.js server/pay.js server/
COPY index.html manifest.webmanifest sw.js ./
COPY core core
COPY engine engine
COPY games games
COPY worlds worlds
COPY build build
COPY admin admin
COPY locker locker
COPY friends friends
COPY privacy privacy
COPY player player
COPY pass pass
COPY lib lib
COPY icons icons
COPY assets assets
ENV PORT=8080
EXPOSE 8080
USER node
CMD ["node", "server/server.js"]
