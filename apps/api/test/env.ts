// Las pruebas de carrera dejan varias conexiones esperando un bloqueo a la vez: el pool no puede
// depender de la cantidad de CPU del equipo que corre las pruebas (E164).
const baseUrl = process.env.DATABASE_URL_TEST ?? 'postgresql://gestion:gestion@localhost:5432/gestion_test';
process.env.DATABASE_URL = baseUrl.includes('connection_limit=')
  ? baseUrl
  : `${baseUrl}${baseUrl.includes('?') ? '&' : '?'}connection_limit=10`;
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'secreto-de-test';
process.env.ARCA_CLAVE_MAESTRA = process.env.ARCA_CLAVE_MAESTRA ?? 'MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=';
process.env.TRANSPORTE_CORREO = 'prueba';
