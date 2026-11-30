# B1 Preliminary – Practice Test (Evolve 3, Units 1–10)

Simulado no formato **Cambridge B1 Preliminary (PET)**, feito para os alunos responderem **no celular**.

- **Reading:** 6 partes, 32 questões
- **Writing:** 2 partes (Q33 e Q34 ou Q35), digitadas no app ou entregues no papel
- O **Speaking** é aplicado presencialmente e não faz parte do app.

## Como funciona

1. O aluno abre o link (GitHub Pages), informa o nome e a turma, e faz a prova com uma questão por tela.
2. As respostas ficam salvas no próprio celular enquanto ele faz a prova.
3. Quando o aluno sai do app (troca de aplicativo ou de aba), isso é registrado.
4. Ao enviar, as respostas vão para um **Google Apps Script**, que corrige o Reading e grava tudo numa **planilha do Google** do professor.

> 🔒 **O gabarito não está neste repositório.** A correção acontece só no Apps Script, dentro da conta Google do professor.

## Estrutura

| Arquivo | Conteúdo |
|---|---|
| `index.html` | Página do app |
| `css/style.css` | Visual (mobile-first) |
| `js/questions.js` | Questões da prova (sem respostas) |
| `js/app.js` | Navegação, salvamento local, registro de saídas e envio |
| `js/config.js` | URL do Apps Script e lista de turmas |

## Configuração

Em `js/config.js`:

```js
window.B1_CONFIG = {
  ENDPOINT: "https://script.google.com/macros/s/…/exec", // URL do Apps Script
  CLASSES: ["B1 - Seg. 14h"]                             // turmas
};
```

## Dicas para o professor

- Para **zerar a prova em um celular** (por exemplo, num aparelho de teste), abra o link com `?reset` no final, como em `…/b1-preliminary-test/?reset`.
- Em cada celular, um aluno só consegue enviar a prova uma vez. Envios repetidos com o mesmo código são ignorados pela planilha.
- Bloquear a tela também conta como "saída do app". Considere isso ao analisar a coluna **Saídas do app**.
