 #file->  runs the Fastapi backend
from fastapi import FastAPI

if __package__:
    from .rag_utils import (
        ask_llm,
        build_faiss_index,
        create_embeddings,
        extract_video_id,
        get_transcript,
        retrieve_chunks,
        split_text,
    )
else:
    from rag_utils import (
        ask_llm,
        build_faiss_index,
        create_embeddings,
        extract_video_id,
        get_transcript,
        retrieve_chunks,
        split_text,
    )

from fastapi.middleware.cors import CORSMiddleware

 #create a FastAPI app
app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], 
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def root():
    return {
        "message": "YouTube Chatbot API is running",
        "docs": "/docs",
        "endpoints": ["/process_video", "/ask"],
    }


#Global instances
chunks = []
index = None

#1 video processing endpoint
@app.post("/process_video")
def process_video(url: str):
    global chunks, index

    #extract video id safty
    video_id = extract_video_id(url)
    if not video_id:
        return {"error": "Invalid YouTube URL"}

    #Get transcript
    text = get_transcript(video_id)
    if text is None:
        return {"error": "Transcript not available for this video"}

    #Split transcript into chunks
    chunks = split_text(text)

    #Create embeddings
    embeddings = create_embeddings(chunks)

    #Build FAISS index
    index = build_faiss_index(embeddings)

    return {"message": "Video processed successfully"}

#2. Question endpoint
@app.post("/ask")
def ask(question: str):
    if index is None:
        return{"error": "Please process a video first"}
    
    try:
        # convert: question to embedding
        query_embedding = create_embeddings([question])[0]

        # Retrieve Relevant chunks
        top_chunks = retrieve_chunks(index, query_embedding)
        if len(top_chunks) == 0:
            return {"answer": "No relevant content found in the video" }

        # combine the context
        context_chunks = []
        for i in top_chunks:
            if i < len(chunks):
                context_chunks.append(chunks[i])


        context = " ".join(context_chunks)

        print("Retrieved chunks: ", top_chunks)
        print("Context preview: ", context[:300])

        # Ask LLM

        answer = ask_llm(context, question)
        #Return the answer
        return {"answer": answer}

    except Exception as e:
        print("Ask error: ", e)
        return {"error": str(e)}
