FROM golang:1.27.5-bookworm AS build
WORKDIR /src
COPY relay/go.mod relay/go.sum ./
RUN go mod download
COPY relay/*.go ./
RUN CGO_ENABLED=0 go build -trimpath -o /relay .

FROM scratch AS relay
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=build /relay /relay
COPY licenses/gorilla-websocket.txt licenses/golang-jwt.txt /licenses/
USER 65532:65532
ENTRYPOINT ["/relay"]

FROM nginx:alpine AS web
COPY nginx.conf /etc/nginx/conf.d/default.conf
WORKDIR /srv/3d-map
COPY index.html gerosios.js locale.js location.js sw.js ./
COPY play/*.js ./play/
COPY vendor/three-0.170.0/ ./vendor/three-0.170.0/
COPY vendor/livekit-client-2.26.3/ ./vendor/livekit-client-2.26.3/
COPY data/canopy.json data/city.json data/courtyards.json data/house_overrides.json data/terrain.json ./data/
COPY LICENSE DATA.md ./
RUN chmod -R a+rX /srv/3d-map
