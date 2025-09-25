<?php
// Datos de conexión
$host = getenv("ENDPOINT");     // o 'localhost' si quieres usar socket
$usuario = getenv("USERD");  // nombre de tu base de datos
$contrasena = getenv("PASSD");      // contraseña de MySQL
$base_datos = getenv("DATABASE");  // nombre de la base de datos

$conexion = new mysqli($host, $usuario, $contrasena, $base_datos);

if ($conexion->connect_error) {
    die("Error de conexión: " . $conexion->connect_error);
}

// recibir el nombre desde el input del formulario

