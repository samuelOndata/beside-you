"""Running notes and Markdown export."""


def to_markdown(title: str, notes: list[str]) -> str:
    body = "\n\n".join(notes)
    return f"# {title}\n\n{body}\n"
