from importlib import import_module
OpenAI = import_module("openai").OpenAI
import re
faiss = import_module("faiss")
import numpy as np
if __package__:
    from .config import OPENAI_API_KEY, EMBEDDING_MODEL, LLM_MODEL
else:
    from config import OPENAI_API_KEY, EMBEDDING_MODEL, LLM_MODEL

#Initialize the OpenAI client
client = OpenAI(api_key=OPENAI_API_KEY)

#Extracting the YT video ID
def extract_video_id(url):
    patterns = [
        r"(?:v|\/)([0-9A-Za-z_-]{11}).*",  
        r"youtu\.be\/([0-9A-Za-z_-]{11})",
        r"shorts\/([0-9A-Za-z_-]{11})"
    ]

    for pattern in patterns:
       match = re.search(pattern, url)
       # if we find a match
       if match:
            return match.group(1)
    return None


# 2. Fetching the video transcript(vedio id -> full transcript)
def get_transcript(video_id):
    try:
        YouTubeTranscriptApi = import_module("youtube_transcript_api").YouTubeTranscriptApi
        ytt_api = YouTubeTranscriptApi()
        try:
            transcript_data = ytt_api.fetch(video_id, language=["en"])
        except Exception:
            transcript_list = ytt_api.list(video_id)
            transcript_data = next(iter(transcript_list)).fetch()

        full_text = " ".join(item.text for item in transcript_data)
        return re.sub(r"\s+", " ", full_text)

    except Exception as e:
        print("Transcript error: ", e)
        return None

# Splitting the transcript into chunks
def split_text(text, chunk_size=150):
    words = text.split()
    return [
        " ".join(words[i:i + chunk_size])
        for i in range(0, len(words), chunk_size)
    ]

#4. Creating embeddings (creating embeddings from chunks: text chunks -> embeddings vectors)
def create_embeddings(text_list):
    response = client.embeddings.create(
        model=EMBEDDING_MODEL,
        input=text_list
    )
    return np.array([item.embedding for item in response.data]).astype("float32")

#5. Building the FAISS index (store embeddings -> (in) -> vector -> search)
# FAISS - fast similarity search on vectors
def build_faiss_index(embeddings):
    index = faiss.IndexFlatL2(embeddings.shape[1]) 
    index.add(embeddings)
    return index

#6 Retrieving relevant chunks(searcch Faiss insex -> return:most relevant chunks for usewr query)
def retrieve_chunks(index, query_embedding, k=3):
    distances, indices = index.search(
        np.array([query_embedding]).astype("float32"), k
    )
    return indices[0]

#7 Asking LLM (send:retrieved transcripts context & user question -> LLM Model)
def ask_llm(context, question):
    if not context.strip():
        return "Sorry I couldn't find any relevant information in the video transcript"
    #Truncate context
    context = context[:6000]

    prompt = f""" You are an AI assistant answering questions about a YouTube video.
    The transcript may be in any lanuage(Kannada, Hindi, English, etc)
    Always answer in English using the provided content.

    Transcript Context:
    {context}

    Question:
    {question}
 
    Answer clearly in English:"""

    #calling LLM API
    response = client.chat.completions.create(
        model=LLM_MODEL,
        messages=[
            {"role": "system", "content": "You answer the question about YouTube videos."},
            {"role": "user", "content": prompt}
        ]
    )
    return response.choices[0].message.content
