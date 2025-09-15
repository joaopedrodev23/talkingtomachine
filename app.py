from fastapi import FastAPI, Request, UploadFile, File, Form
from fastapi.responses import StreamingResponse, JSONResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from database import SessionLocal, init_db, Chat, Message, Upload
from sqlalchemy.orm import Session
from datetime import datetime
from openai import OpenAI
import os
from dotenv import load_dotenv

# === Configurações ===
load_dotenv()
client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))

app = FastAPI()

# Servir arquivos estáticos (css, js, imagens, etc.)
app.mount("/static", StaticFiles(directory="static"), name="static")

# Templates (para o index.html)
templates = Jinja2Templates(directory="templates")

# Cria tabelas do banco
init_db()


# === Rotas ===
@app.get("/", response_class=HTMLResponse)
async def get_index(request: Request):
    """Renderiza o index.html"""
    return templates.TemplateResponse("index.html", {"request": request})


@app.post("/chat-stream")
async def chat_stream(request: Request):
    """Recebe mensagem do usuário e retorna resposta da OpenAI via streaming"""
    data = await request.json()
    message = data.get("message")
    chat_id = data.get("chatId")
    history = data.get("history", [])

    db: Session = SessionLocal()

    # Garante que o chat existe
    chat = db.query(Chat).filter(Chat.chat_id == chat_id).first()
    if not chat:
        chat = Chat(chat_id=chat_id)
        db.add(chat)
        db.commit()
        db.refresh(chat)

    # Salva mensagem do usuário
    user_msg = Message(role="user", content=message, chat_id=chat.id)
    db.add(user_msg)
    db.commit()

    # Monta histórico para a OpenAI
    messages = [{"role": "system", "content": "Você é um assistente útil, direto e educado. Responda em português do Brasil."}]
    for m in history:
        messages.append({"role": m["role"], "content": m["content"]})
    messages.append({"role": "user", "content": message})

    # Streaming da resposta
    def generate():
        stream = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=messages,
            temperature=0.7,
            stream=True,
        )
        reply = ""
        for chunk in stream:
            delta = chunk.choices[0].delta
            if delta and delta.content:
                reply_text = delta.content
                reply += reply_text
                yield reply_text

        # Salva resposta no banco
        bot_msg = Message(role="assistant", content=reply, chat_id=chat.id)
        db.add(bot_msg)
        db.commit()

    return StreamingResponse(generate(), media_type="text/plain")


@app.post("/upload")
async def upload_file(file: UploadFile = File(...), chatId: str = Form(...)):
    """Recebe arquivo, salva no banco e retorna preview"""
    db: Session = SessionLocal()
    chat = db.query(Chat).filter(Chat.chat_id == chatId).first()
    if not chat:
        chat = Chat(chat_id=chatId)
        db.add(chat)
        db.commit()
        db.refresh(chat)

    try:
        content = await file.read()
        preview = ""

        if file.filename.endswith(".txt"):
            preview = content.decode("utf-8")[:2000]
        elif file.filename.endswith(".pdf"):
            from PyPDF2 import PdfReader
            import io
            pdf = PdfReader(io.BytesIO(content))
            text = ""
            for page in pdf.pages[:5]:
                text += page.extract_text() or ""
            preview = text[:2000]
        else:
            preview = "Formato de arquivo não suportado."

        upload = Upload(filename=file.filename, content=preview, chat_id=chat.id)
        db.add(upload)
        db.commit()

        return {"message": "Arquivo enviado com sucesso!", "preview": preview}

    except Exception as e:
        return {"error": f"Erro ao processar arquivo: {e}"}


@app.post("/clear-uploads")
async def clear_uploads(request: Request):
    """Apaga todos os uploads de um chat"""
    data = await request.json()
    chat_id = data.get("chatId")

    db: Session = SessionLocal()
    chat = db.query(Chat).filter(Chat.chat_id == chat_id).first()
    if chat:
        db.query(Upload).filter(Upload.chat_id == chat.id).delete()
        db.commit()

    return {"message": "Uploads apagados com sucesso!"}
