FROM node:24-alpine

WORKDIR /usr/src/app

# Copia solo el package.json para cachear las dependencias
COPY package*.json ./

# Instala TODAS las dependencias (incluyendo nodemon de dev)
RUN npm install

# -----------------------------------------------------------
# ¡NO COPIES EL CÓDIGO FUENTE AQUÍ! (sin 'COPY . .')
# El código se montará a través de un volumen de docker-compose
# -----------------------------------------------------------

EXPOSE 4001

# El comando por defecto ahora será correr el script 'dev'
CMD ["npm", "run", "dev"]
