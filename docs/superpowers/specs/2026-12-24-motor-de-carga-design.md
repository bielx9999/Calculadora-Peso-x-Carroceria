# Novo motor de cálculo de carga

## Por quê
A transportadora recebe a carga do cliente (muitas vezes importação, sem saber quantos veículos precisa) e escolhe os veículos a acionar. O objetivo é atender com o **menor número de veículos** e, no empate, com os menores veículos que atendem.

O motor anterior pedia veículos a mais: 26 paletes de 120 × 100 cm cabem em uma carreta de 14 × 2,48 m, e ele sugeria duas.

## Caminhos avaliados
1. Ajustar o cálculo atual: rápido, mas desperdiça espaço em cargas misturadas.
2. **Refazer o motor (escolhido pelo usuário).**
3. Otimizador 3D externo: dependência e custo sem ganho claro para paletes e peças.

## Regras
- Cadastro de veículos por tipo, sem placa e sem limite de quantidade.
- 2 cm entre itens (regra que já existia). Itens giram só no piso, nunca tombam.
- Só se empilha o mesmo produto, até o menor destes limites: unidades por pilha, altura útil do veículo, capacidade do veículo.
- Peso por unidade é opcional. Itens sem peso dividem igualmente o que sobra do peso total, com aviso de estimativa.
- Altura do veículo é opcional. Sem ela, o empilhamento não é conferido e o resultado avisa.
- O número de veículos não depende da arrumação escolhida na tela; ela só muda o desenho, quando couber.
- O resultado compara com um mínimo teórico válido. Se for igual, o menor número está comprovado; se não, "talvez dê para reduzir".
- A equipe pode trocar um veículo e ver se tudo ainda cabe e o que sobra.
- O cálculo é determinístico e tem limite de esforço: a mesma carga dá sempre a mesma resposta.

## Fora desta etapa
Login, status de expedição, impressão, importação de packing list, peso por eixo, ordem de entrega.

## Plano
1. `src/lib/empacotamento.ts`: preenche o piso de um veículo (retângulos livres máximos), respeitando peso, altura e pilha.
2. `src/lib/limite-inferior.ts`: mínimo teórico por peso e por piso (funções dual-viáveis).
3. `src/lib/otimizar-frota.ts`: busca o menor número de veículos, depois a composição mais barata, e carrega uma frota fixa.
4. `src/lib/calcular-carga.ts`: monta o resultado; API aceita `frota` e peso total opcional.
5. Migração 007 (`produtos.peso_kg`, `veiculos.altura_util_m`), cadastro e telas.
6. Conferência: cargas geradas com solução conhecida, verificação independente de sobreposição, uso real no navegador.
