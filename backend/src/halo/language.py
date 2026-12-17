"""English or French: the language the user chose in the app.

It decides which language speech is listened for, which language the model answers in, and
the language of the few messages the backend writes itself. English is the fallback.
"""

from __future__ import annotations

LANGUAGES = ("en", "fr")

# The instruction added to the question, so the model answers in the chosen language even
# when the screen shows another one.
_ANSWER_IN = {"fr": "Answer in French."}

FRENCH = {
    "{label} didn't accept your API key. Check it in Halo's settings, or switch back to the free local model.": (
        "{label} n'a pas accepté votre clé API. Vérifiez-la dans les réglages de Halo, "
        "ou revenez au modèle local gratuit."
    ),
    "{label} says the key has no credit left or is being used too fast. Wait a moment, or switch back to the free local model.": (
        "{label} indique que la clé n'a plus de crédit ou est trop sollicitée. Patientez un peu, "
        "ou revenez au modèle local gratuit."
    ),
    "{label} doesn't know that model. Clear the model name in settings to use the default.": (
        "{label} ne connaît pas ce modèle. Videz le nom du modèle dans les réglages pour "
        "utiliser celui par défaut."
    ),
    "{label} is having trouble right now. Try again in a moment.": (
        "{label} rencontre un problème en ce moment. Réessayez dans un instant."
    ),
    "I can't reach {label}. Are you online?": "Je n'arrive pas à joindre {label}. Êtes-vous connecté à Internet ?",
    "I can't reach Ollama. Is it running? Start the Ollama app and try again.": (
        "Je n'arrive pas à joindre Ollama. Est-il lancé ? Ouvrez l'application Ollama et réessayez."
    ),
    "The model {model} isn't downloaded yet. In a terminal, run: ollama pull {model}": (
        "Le modèle {model} n'est pas encore téléchargé. Dans un terminal, lancez : ollama pull {model}"
    ),
    "The model took too long to answer. Try again, or try a smaller model.": (
        "Le modèle a mis trop de temps à répondre. Réessayez, ou essayez un modèle plus petit."
    ),
    "I got muddled reading the screen. Could you ask again?": (
        "Je me suis embrouillé en lisant l'écran. Pouvez-vous redemander ?"
    ),
    "I couldn't read the screenshot. Please try again.": (
        "Je n'ai pas pu lire la capture d'écran. Réessayez, s'il vous plaît."
    ),
    "Something went wrong: {error}": "Un problème est survenu : {error}",
}


def pick(language: str | None) -> str:
    """One of LANGUAGES, from a code such as "fr" or "fr-FR"."""
    code = (language or "en").lower().split("-")[0]
    return code if code in LANGUAGES else "en"


def say(template: str, language: str | None = "en", **values: object) -> str:
    """A message in the chosen language, with its values filled in."""
    text = FRENCH.get(template, template) if pick(language) == "fr" else template
    return text.format(**values)


def with_answer_language(question: str, language: str | None) -> str:
    """The question plus, when not English, which language to answer in."""
    hint = _ANSWER_IN.get(pick(language))
    return f"{question}\n\n({hint})" if hint and question.strip() else question
