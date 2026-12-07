// Deixa uma rejeição sem tratamento, com um texto fictício que não pode aparecer no
// resultado. No Node, ela vira o evento `error` da thread.
void Promise.reject(new Error("FICTITIOUS-REJECT-MARKER"));
