import os
from dotenv import load_dotenv
from openai import OpenAI

load_dotenv()
client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))

SYSTEM_PROMPT = "Você é um assistente útil, direto e educado. Responda em português do Brasil."

def main():
    print("Chat Helper iniciado. Digite /sair para encerrar.\n")

    messages = [{"role": "system", "content": SYSTEM_PROMPT}]

    while True:
        user = input("Você: ").strip()
        if not user:
            continue
        if user.lower() in ("/sair", "/quit", "/exit"):
            break

        messages.append({"role": "user", "content": user})

        # Streaming da resposta
        stream = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=messages,
            temperature=0.7,
            stream=True,
        )

        print("\nBot: ", end="", flush=True)
        reply = ""
        for chunk in stream:
            delta = chunk.choices[0].delta
            if delta and delta.content:
                print(delta.content, end="", flush=True)
                reply += delta.content
        print("\n")

        messages.append({"role": "assistant", "content": reply})

if __name__ == "__main__":
    main()
