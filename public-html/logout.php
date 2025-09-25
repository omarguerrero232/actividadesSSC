<?php
session_start();
unset($_SESSION['usuario_id']);
unset($_SESSION['usuario_nombre']);

$saml_lib_path = '/var/www/simplesaml/src/_autoload.php';
require_once($saml_lib_path);

$SP_ORIGEN = getenv('SOURCE');

$as = new \SimpleSAML\Auth\Simple($SP_ORIGEN);
$as->logout("http://localhost/proyecto/index.php");