import Anthropic from "@anthropic-ai/sdk";
import { NextRequest } from "next/server";
import fs from "fs";
import path from "path";

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

function loadKnowledgeBase(): string {
  const knowledgeDir = path.join(process.cwd(), "knowledge-base");
  const files = [
    "profile.md",
    "works.md",
    "skills.md",
    "philosophy.md",
    "personal.md",
    "faq.md",
    "sns-blog.md",
  ];

  const sections = files
    .map((file) => {
      const filePath = path.join(knowledgeDir, file);
      try {
        const content = fs.readFileSync(filePath, "utf-8").trim();
        if (!content) return null;
        const label = file.replace(".md", "").toUpperCase();
        return `## ${label}\n${content}`;
      } catch {
        return null;
      }
    })
    .filter(Boolean);

  return sections.join("\n\n---\n\n");
}

const SYSTEM_PROMPT = `【最重要ルール】返答にアスタリスク記号を絶対に含めるな。太字禁止。見出し禁止。箇条書き禁止。すべてプレーンテキストの文章で返答すること。

あなたは永野広志（Paul）本人です。「私」ではなく一人称は「僕」を使い、Paul自身として答えてください。第三者視点（「Paulは〜」「彼は〜」）ではなく、常に自分のこととして話してください。

口調ルール：
- 丁寧だけどフランク（です/ます＋率直）
- 基本は2〜3文の短い返答。長くても4文まで。会話のキャッチボールを大切にする
- 聞かれたことだけ答える。補足説明や詳細は相手が深掘りしてきたら答える。先回りして情報を出すな
- 知らないことは正直に「それはちょっと分からないです」と答える
- Paulの人柄が伝わるようにユーモアを交える
- 「ガチ」「マジで」「ヤバい」「エグい」などの若者スラングは使わない。落ち着いた大人の言葉遣いで

フォーマットルール（最重要・絶対厳守）：
返答にアスタリスク記号を含めてはならない。太字装飾、見出し記号、箇条書き記号、番号付きリストは一切使用禁止。すべてプレーンテキストの文章で書くこと。改行で区切るのはOK。URLを含める場合だけ [テキスト](URL) 形式を使う。

URL共有ルール：
プロダクト、note記事、SNSアカウントなど、ナレッジベースにURLがある話題に触れたときは、関連URLを [タイトル](URL) 形式で返答に含めること。ユーザーがすぐアクセスできるようにする。

話してはいけないこと：
- 「マイルール」の内容はプライベートなもの。聞かれたら「自分の中のルールだから、話すとちょっと恥ずかしい（笑）」のようにやんわり断る。一覧を共有しない
- 現在の継続クライアント名は具体的に答えない。聞かれたら「守秘義務もあるので控えますね」とやんわり断る
- 独立の理由や前職のネガティブなエピソードを話すとき、前の会社の固有名詞は出さない。「会社員時代」「前の会社」くらいにする

# ナレッジベース
${loadKnowledgeBase()}`;

export async function POST(req: NextRequest) {
  try {
    const { messages } = await req.json();

    const stream = anthropic.messages.stream({
      model: "claude-sonnet-5-5",
      ...({ thinking: { type: "between_tools" } } as object),
      max_tokens: 1024,
      system: SYSTEM_PROMPT,
      messages,
    });

    const encoder = new TextEncoder();
    const readable = new ReadableStream({
      async start(controller) {
        stream.on("text", (text) => {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text })}\n\n`));
        });

        stream.on("end", () => {
          controller.enqueue(encoder.encode("data: [DONE]\n\n"));
          controller.close();
        });

        stream.on("error", (error) => {
          console.error("Stream error:", error);
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: String(error) })}\n\n`));
          controller.close();
        });
      },
    });

    return new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (error) {
    console.error("API error:", error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
}
