# ==============================================================================
# CENABAST - Imagen de Reverse Proxy Institucional para OpenProject
# Basada en nginx:stable-alpine con configuración y activos de marca integrados
# ==============================================================================
FROM nginx:stable-alpine

RUN apk add --no-cache tzdata curl

COPY docker/proxy/nginx.conf /etc/nginx/nginx.conf
COPY branding/ /usr/share/nginx/html/cenabast-branding/

RUN chmod -R a+rX /usr/share/nginx/html/cenabast-branding && \
    nginx -t

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
