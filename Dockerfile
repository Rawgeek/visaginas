FROM golang:1.27.5-bookworm AS build
WORKDIR /src
COPY relay/go.mod relay/go.sum ./
RUN go mod download
COPY relay/*.go ./
RUN CGO_ENABLED=0 go build -trimpath -o /relay .

FROM scratch AS relay
COPY --from=build /relay /relay
COPY licenses/gorilla-websocket.txt /licenses/gorilla-websocket.txt
USER 65532:65532
ENTRYPOINT ["/relay"]

FROM nginx:alpine AS web
COPY nginx.conf /etc/nginx/conf.d/default.conf
WORKDIR /srv/3d-map
COPY index.html gerosios.js locale.js location.js sw.js ./
COPY play/*.js ./play/
COPY vendor/three-0.170.0/ ./vendor/three-0.170.0/
COPY data/canopy.json data/city.json data/courtyards.json data/terrain.json ./data/
COPY LICENSE DATA.md ./
RUN chmod -R a+rX /srv/3d-map
