# store the configuration variables
import os
from importlib import import_module
from pathlib import Path

try:
	load_dotenv = import_module("dotenv").load_dotenv
except ModuleNotFoundError:
	def load_dotenv(dotenv_path=None):
		env_file = Path(dotenv_path) if dotenv_path else Path(__file__).with_name(".env")
		if not env_file.is_file():
			return

		for line in env_file.read_text(encoding="utf-8").splitlines():
			line = line.strip()
			if not line or line.startswith("#") or "=" not in line:
				continue
			key, value = line.split("=", 1)
			value = value.strip().strip("\"'")
			os.environ.setdefault(key.strip(), value)


# loading the env var
load_dotenv(dotenv_path=Path(__file__).with_name(".env"))

#Getting the OpenAI API key
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")

#Embeding the model for getting  vector embeddings
EMBEDDING_MODEL = "text-embedding-3-small"

#LLM model generating the ans
LLM_MODEL = "gpt-3.5-turbo"