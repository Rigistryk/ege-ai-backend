
import express from "express";
import cors from "cors";
import crypto from "crypto";

const app = express();

app.use(cors({
  origin: "*",
  methods: ["GET", "POST"],
  allowedHeaders: ["Content-Type"]
}));

app.use(express.json({ limit: "1mb" }));

const PORT = process.env.PORT || 3000;

let cachedToken = null;
let tokenExpiresAt = 0;

async function getGigaChatToken() {
  if (cachedToken && Date.now() < tokenExpiresAt) {
    return cachedToken;
  }

  const authKey = process.env.GIGACHAT_AUTH_KEY;

  if (!authKey) {
    throw new Error("Не задан GIGACHAT_AUTH_KEY");
  }

  const response = await fetch(
    "https://ngw.devices.sberbank.ru:9443/api/v2/oauth",
    {
      method: "POST",
      headers: {
        "Authorization": `Basic ${authKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
        "Accept": "application/json",
        "RqUID": crypto.randomUUID()
      },
      body: "scope=GIGACHAT_API_PERS"
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      `Ошибка получения токена: ${response.status} ${JSON.stringify(data)}`
    );
  }

  cachedToken = data.access_token;
  tokenExpiresAt = (data.expires_at || Date.now() + 1700000) - 60000;

  return cachedToken;
}

app.get("/", (req, res) => {
  res.json({
    status: "ok",
    service: "EGE AI Backend"
  });
});

app.post("/api/teacher", async (req, res) => {
  try {
    const { subject, message } = req.body;

    if (!message || typeof message !== "string") {
      return res.status(400).json({
        error: "Напиши вопрос преподавателю"
      });
    }

    const token = await getGigaChatToken();

    const response = await fetch(
      "https://api.giga.chat/v1/chat/completions",
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${token}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          model: "GigaChat",
          messages: [
            {
              role: "system",
              content: `Ты опытный преподаватель ЕГЭ 2027 по ${subject || "химии и биологии"}.
Объясняй материал простым языком.
Разбирай задания пошагово.
Объясняй ошибки и показывай правильное решение.
Ориентируйся на формат ЕГЭ.`
            },
            {
              role: "user",
              content: message
            }
          ],
          temperature: 0.7,
          max_tokens: 2000
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      throw new Error(
        `Ошибка GigaChat: ${response.status} ${JSON.stringify(data)}`
      );
    }

    res.json({
      answer: data.choices?.[0]?.message?.content || "Ответ не получен"
    });

  } catch (error) {
    console.error("Ошибка AI:", error);

    res.status(500).json({
      error: "Не удалось связаться с AI-преподавателем",
      details: error.message
    });
  }
});

app.listen(PORT, () => {
  console.log(`EGE AI Backend запущен на порту ${PORT}`);
});
