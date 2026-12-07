// Escreve marcadores fictícios em stdout e stderr e depois falha. Nenhum deles pode
// aparecer na saída do processo que chamou o startStep.
process.stdout.write("FICTITIOUS-STDOUT-MARKER\n");
process.stderr.write("FICTITIOUS-STDERR-MARKER\n");
// A falha vem numa volta seguinte do event loop, para a saída já ter sido enviada.
setTimeout(() => {
	throw new Error("FICTITIOUS-PRINT-MARKER");
}, 200);
