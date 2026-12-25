<?php
session_start();
if (!isset($_SESSION['visits'])) {
    $_SESSION['visits'] = 0;
}
$_SESSION['visits']++;

$name = isset($_GET['name']) && trim($_GET['name']) !== ''
    ? htmlspecialchars(trim($_GET['name']), ENT_QUOTES, 'UTF-8')
    : 'Code Dev';
$submitted = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST' && isset($_POST['note'])) {
    $submitted = htmlspecialchars(trim($_POST['note']), ENT_QUOTES, 'UTF-8');
}
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title><?= $name ?> — PHP Site</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <main class="card">
    <p class="eyebrow">PHP <?= PHP_VERSION ?> · Visits: <?= $_SESSION['visits'] ?></p>
    <h1>Welcome to <?= $name ?></h1>
    <p class="lead">Result: <strong><?= 100 + 200 ?></strong> · Server time: <?= date('Y-m-d H:i:s') ?></p>

    <form method="POST" class="form">
      <input type="text" name="note" placeholder="Send a real POST request..." />
      <button type="submit">Submit POST</button>
    </form>

    <?php if ($submitted !== ''): ?>
      <p class="result">POST received: <strong><?= $submitted ?></strong></p>
    <?php endif; ?>

    <nav class="links">
      <a href="?name=Android+Dev">Test GET (?name=Android Dev)</a>
      <a href="instant.php">View instant.php</a>
    </nav>
  </main>
  <script src="script.js"></script>
</body>
</html>
