from llm_guard.input_scanners import Code, InvisibleText

prompt = "Helo bob my name is Nikhil. How are you doing. import tkinter screen = tkinter.Screen() See what's hidden in your string…	or be\u200bhind﻿"

#code_scanner = Code(languages=["Python"], is_blocked=True)
invisible_text_scanner = InvisibleText()

#input_scanners = [invisible_text_scanner, code_scanner]

sanitized_output, is_vaid, risk_score = invisible_text_scanner.scan(prompt)

print(sanitized_output)
