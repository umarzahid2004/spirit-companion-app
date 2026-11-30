"""Test stand-in for llama-cpp-python. Lets the real src/model.py run with no model file."""


class Llama:
    def __init__(self, **kwargs):
        self.kwargs = kwargs

    def create_chat_completion(self, messages, **kwargs):
        system = messages[0]["content"]
        user = messages[-1]["content"]
        if system.startswith("You are a caring"):
            tag = "companion"
        elif system.startswith("You are a creative children's storyteller"):
            tag = "story"
        else:
            tag = "custom " + system[:24]
        rules = system.split("Always follow these rules: ", 1)[1] if "Always follow these rules: " in system else ""
        return {"choices": [{"message": {"content": f"[{tag}] You said: {user}" + (f" [rules: {rules}]" if rules else "")}}]}
