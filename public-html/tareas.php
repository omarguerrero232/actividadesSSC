<?php
session_start();
require 'conexion.php';

// --- Encabezados ---
header('Content-Type: application/json; charset=utf-8');

// --- Verificación de Sesión ---
if (!isset($_SESSION['usuario_id']) || empty($_SESSION['usuario_id']) || $_SESSION['usuario_id'] === 'error_id') {
    http_response_code(401);
    echo json_encode(["status" => "error", "message" => "No hay sesión de usuario activa."]);
    exit;
}

$usuario_id = $_SESSION['usuario_id'];
$metodo = $_SERVER['REQUEST_METHOD'];

// Helper: leer JSON de entrada
function read_json_input() {
    $raw = file_get_contents('php://input');
    if (empty($raw)) return [];
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

switch ($metodo) {

    // --- AGREGAR una nueva tarea ---
    case 'POST':
        $datos = read_json_input();

        if (!isset($datos['titulo']) || empty(trim($datos['titulo']))) {
            http_response_code(400);
            echo json_encode(["status" => "error", "message" => "El título de la tarea es obligatorio."]);
            exit;
        }

        $titulo = trim($datos['titulo']);
        $ip = $_SERVER['REMOTE_ADDR'] ?? '';

        $sql = "INSERT INTO tareas (usuario_id, titulo, estado, fecha_creacion, ip_creacion)
                VALUES (?, ?, 'pendiente', NOW(), ?)";
        if ($stmt = $conexion->prepare($sql)) {
            $stmt->bind_param('sss', $usuario_id, $titulo, $ip);
            if ($stmt->execute()) {
                $lastId = $conexion->insert_id;
                echo json_encode([
                    "status" => "success",
                    "message" => "Tarea agregada correctamente",
                    "id" => $lastId,
                    "titulo" => $titulo
                ]);
            } else {
                http_response_code(500);
                echo json_encode(["status" => "error", "message" => "Error en la inserción: " . $stmt->error]);
            }
            $stmt->close();
        } else {
            http_response_code(500);
            echo json_encode(["status" => "error", "message" => "Prepare falló: " . $conexion->error]);
        }
        break;

    // --- OBTENER todas las tareas del usuario ---
    case 'GET':
        $sql = "SELECT id, titulo, estado FROM tareas WHERE usuario_id = ? ORDER BY fecha_creacion DESC";
        if ($stmt = $conexion->prepare($sql)) {
            $stmt->bind_param('s', $usuario_id);
            if ($stmt->execute()) {
                $result = $stmt->get_result();
                $tareas = [];
                while ($row = $result->fetch_assoc()) {
                    $tareas[] = $row;
                }
                echo json_encode(["status" => "success", "data" => $tareas]);
            } else {
                http_response_code(500);
                echo json_encode(["status" => "error", "message" => "Error al obtener tareas: " . $stmt->error]);
            }
            $stmt->close();
        } else {
            http_response_code(500);
            echo json_encode(["status" => "error", "message" => "Prepare falló: " . $conexion->error]);
        }
        break;

    // --- ACTUALIZAR el estado de una tarea ---
    case 'PUT':
        $datos = read_json_input();

        if (!isset($datos['id']) || !is_numeric($datos['id'])) {
            http_response_code(400);
            echo json_encode(["status" => "error", "message" => "ID de tarea inválido."]);
            exit;
        }

        $tarea_id = intval($datos['id']);

        // Obtenemos el estado actual
        $sql = "SELECT estado FROM tareas WHERE id = ? AND usuario_id = ?";
        if ($stmt = $conexion->prepare($sql)) {
            $stmt->bind_param('is', $tarea_id, $usuario_id);
            if ($stmt->execute()) {
                $result = $stmt->get_result();
                $tarea = $result->fetch_assoc();
                $stmt->close();

                if (!$tarea) {
                    http_response_code(404);
                    echo json_encode(["status" => "error", "message" => "Tarea no encontrada o no tienes permiso"]);
                    exit;
                }

                $nuevo_estado = ($tarea['estado'] === 'pendiente') ? 'completada' : 'pendiente';

                $sql_upd = "UPDATE tareas SET estado = ? WHERE id = ? AND usuario_id = ?";
                if ($stmt2 = $conexion->prepare($sql_upd)) {
                    $stmt2->bind_param('sis', $nuevo_estado, $tarea_id, $usuario_id);
                    if ($stmt2->execute()) {
                        echo json_encode(["status" => "success", "estado" => $nuevo_estado]);
                    } else {
                        http_response_code(500);
                        echo json_encode(["status" => "error", "message" => "Error al actualizar: " . $stmt2->error]);
                    }
                    $stmt2->close();
                } else {
                    http_response_code(500);
                    echo json_encode(["status" => "error", "message" => "Prepare fallo update: " . $conexion->error]);
                }
            } else {
                http_response_code(500);
                echo json_encode(["status" => "error", "message" => "Error al consultar: " . $stmt->error]);
                $stmt->close();
            }
        } else {
            http_response_code(500);
            echo json_encode(["status" => "error", "message" => "Prepare falló: " . $conexion->error]);
        }
        break;

    // --- ELIMINAR una tarea ---
    case 'DELETE':
        $datos = read_json_input();

        if (!isset($datos['id']) || !is_numeric($datos['id'])) {
            http_response_code(400);
            echo json_encode(["status" => "error", "message" => "ID de tarea inválido."]);
            exit;
        }

        $tarea_id = intval($datos['id']);
        $sql = "DELETE FROM tareas WHERE id = ? AND usuario_id = ?";
        if ($stmt = $conexion->prepare($sql)) {
            $stmt->bind_param('is', $tarea_id, $usuario_id);
            if ($stmt->execute()) {
                if ($stmt->affected_rows > 0) {
                    echo json_encode(["status" => "success", "message" => "Tarea eliminada correctamente"]);
                } else {
                    http_response_code(404);
                    echo json_encode(["status" => "error", "message" => "Tarea no encontrada o no tienes permiso"]);
                }
            } else {
                http_response_code(500);
                echo json_encode(["status" => "error", "message" => "Error al eliminar: " . $stmt->error]);
            }
            $stmt->close();
        } else {
            http_response_code(500);
            echo json_encode(["status" => "error", "message" => "Prepare falló: " . $conexion->error]);
        }
        break;

    // --- Métodos no soportados ---
    default:
        http_response_code(405);
        echo json_encode(["status" => "error", "message" => "Método no soportado"]);
        break;
}
