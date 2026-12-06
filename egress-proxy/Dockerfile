FROM golang:1.25-alpine AS build
WORKDIR /src
COPY go.mod ./
COPY main.go ./
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/egress-proxy .

FROM scratch
COPY --from=build /out/egress-proxy /egress-proxy
COPY --from=build /etc/ssl/cert.pem /etc/ssl/cert.pem
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
USER 65532:65532
EXPOSE 8080
ENTRYPOINT ["/egress-proxy"]
