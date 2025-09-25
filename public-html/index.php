<?php
session_start();

// Si se está procesando un logout, redirigir inmediatamente al login.
if (isset($_GET['logout']) && $_GET['logout'] === 'true') {
    // La sesión ya fue destruida por logout.php. Solo redirigimos.
    header('Location: federacion.php');
    exit;
}

// --- Obtener atributos de federacion ---
ob_start();
require 'federacion.php';
$raw_output = ob_get_contents();
ob_end_clean();

$user_attributes = [];
$lines = preg_split('/(<br\s*\/?>|\n|\r\n)/', $raw_output);
foreach ($lines as $line) {
    if (strpos($line, '=>') !== false) {
        list($key, $value) = explode('=>', $line, 2);
        $user_attributes[trim($key)] = trim($value);
    }
}

// Guardar en sesión
$_SESSION['usuario_id'] = $user_attributes['uCorreo'] ?? 'error_id';
$_SESSION['usuario_nombre'] = $user_attributes['displayName'] ?? 'Usuario Desconocido';

// --- Aquí ya no imprimimos nada de federacion.php ---

require 'conexion.php'; // usa la conexión mysqli que ya tengo ($conexion)

$user_email = $_SESSION['usuario_id'];
$user_nombre = $_SESSION['usuario_nombre'];

// Insertar/actualizar usuario usando mysqli y ON DUPLICATE KEY UPDATE
// Suponemos que la tabla usuarios tiene UNIQUE key en federacion_id o email
$sql_usuarios = "INSERT INTO usuarios (federacion_id, email, nombre)
                VALUES (?, ?, ?)
                ON DUPLICATE KEY UPDATE nombre = ?";
if ($stmt = $conexion->prepare($sql_usuarios)) {
    $stmt->bind_param('ssss', $user_email, $user_email, $user_nombre, $user_nombre);
    if (!$stmt->execute()) {
        // en desarrollo es útil ver el error
        error_log("Error al insertar/actualizar usuario: " . $stmt->error);
    }
    $stmt->close();
} else {
    error_log("Prepare falló usuarios: " . $conexion->error);
}

?>
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="UTF-8">
<title>Mi ToDoList</title>
<link rel="stylesheet" href="style.css">
<link rel=shortcut icon href="#">
<link rel="manifest" href="manifest.json">
</head>
<body>
<div class="container">
    <h1>Mi Lista de Tareas</h1>
    <div class="welcome-msg">Bienvenido, <?php echo htmlspecialchars($_SESSION['usuario_nombre']); ?>!</div>
    <div class="input-area">
        <input type="text" id="tituloInput" placeholder="Escribe una tarea...">
        <button id="agregarBtn">Agregar</button>
    </div>
    <ul id="listaTareas"></ul>
    <div class="logout-area">
        <form id="logoutForm" method="POST" action="logout.php">
            <button type="submit" id="logoutBtn">Cerrar Sesión</button>
        </form>

</div>
<script src="app.js"></script>

</body>
</html>
