const JSON_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8",
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: JSON_HEADERS,
  });
}

function isValidNickname(nickname) {
  return (
    typeof nickname === "string" &&
    /^[\p{L}\p{N} _.-]{2,20}$/u.test(nickname.normalize("NFC").trim())
  );
}

async function getScores(database) {
  const { results } = await database
    .prepare(
      `SELECT nickname, moves, seconds
       FROM scores
       ORDER BY moves ASC, seconds ASC, created_at ASC
       LIMIT 20`,
    )
    .all();

  return jsonResponse({ scores: results });
}

async function createScore(request, database) {
  let score;
  try {
    score = await request.json();
  } catch {
    return jsonResponse({ error: "El cuerpo de la solicitud debe ser JSON válido." }, 400);
  }

  const nickname =
    typeof score?.nickname === "string" ? score.nickname.normalize("NFC").trim() : "";
  const moves = score?.moves;
  const seconds = score?.seconds;

  if (!isValidNickname(nickname)) {
    return jsonResponse({ error: "El apodo debe tener 2 a 20 letras, números o . _ -." }, 400);
  }
  if (!Number.isInteger(moves) || moves < 8 || moves > 1000) {
    return jsonResponse({ error: "La cantidad de jugadas no es válida." }, 400);
  }
  if (!Number.isInteger(seconds) || seconds < 0 || seconds > 86400) {
    return jsonResponse({ error: "El tiempo de la partida no es válido." }, 400);
  }

  await database
    .prepare("INSERT INTO scores (nickname, moves, seconds) VALUES (?, ?, ?)")
    .bind(nickname, moves, seconds)
    .run();

  return jsonResponse({ saved: true }, 201);
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: JSON_HEADERS });
    }

    const url = new URL(request.url);
    if (url.pathname !== "/api/scores") {
      return jsonResponse({ error: "Ruta no encontrada." }, 404);
    }

    try {
      if (request.method === "GET") return await getScores(env.DB);
      if (request.method === "POST") return await createScore(request, env.DB);
      return jsonResponse({ error: "Método no permitido." }, 405);
    } catch (error) {
      console.error("Error en el ranking:", error);
      return jsonResponse({ error: "No se pudo procesar el ranking." }, 500);
    }
  },
};
