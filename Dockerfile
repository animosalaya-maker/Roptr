# Serves the Roptır web app (PWA) as static files. The game server will join it later.
FROM nginx:1.27-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html manifest.webmanifest sw.js /usr/share/nginx/html/
COPY core /usr/share/nginx/html/core
COPY engine /usr/share/nginx/html/engine
COPY games /usr/share/nginx/html/games
COPY worlds /usr/share/nginx/html/worlds
COPY locker /usr/share/nginx/html/locker
COPY lib /usr/share/nginx/html/lib
COPY icons /usr/share/nginx/html/icons
COPY assets /usr/share/nginx/html/assets
EXPOSE 80
