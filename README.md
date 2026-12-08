# Transformation FX — protótipo

Extensão experimental para Owlbear Rodeo.

## Requisitos

- Node.js LTS
- npm
- Conta/sala no Owlbear Rodeo

## Instalação local

1. Extraia a pasta `transformation-fx`.
2. Abra essa pasta no VS Code.
3. Abra o terminal integrado (`Terminal > New Terminal`).
4. Execute:

   ```bash
   npm install
   npm run dev
   ```

5. O Vite deverá informar um endereço local, normalmente `http://localhost:5173`.
6. No perfil do Owlbear Rodeo, adicione uma extensão usando:
   `http://localhost:5173/manifest.json`
7. Habilite a extensão na sala e abra a ação Transformation FX.

## Fluxo do mestre

1. Escolha um token alternativo na biblioteca do Owlbear.
2. Escolha um GIF na categoria Attachments.
3. Dê um nome e salve a transformação.
4. Selecione um ou mais tokens de personagem no mapa.
5. Marque as transformações que esses tokens poderão usar.
6. Clique em "Salvar vínculo nos tokens".

## Fluxo dos jogadores

1. Clique com o botão direito em um token vinculado.
2. Escolha `Transformar: nome`.
3. Para voltar, clique com o botão direito e escolha `Reverter: nome`.

## Observações importantes

- A biblioteca é salva na metadata da cena.
- Os vínculos são salvos na metadata de cada token. Ao excluir o token, o vínculo vai junto.
- O GIF é criado como uma imagem na camada ATTACHMENT e ligado ao token.
- O comportamento de animação de GIF depende de como a versão atual do renderizador do Owlbear processa `image/gif`. Se aparecer apenas o primeiro quadro, teste um arquivo de vídeo compatível com a API de imagem do Owlbear (a documentação de ImageContent cita `video/mp4`).
- A rotação é feita por atualizações sucessivas do item compartilhado. Teste com poucos tokens primeiro, pois cada quadro gera uma atualização sincronizada.
- Este é um protótipo inicial: permissões da sala podem impedir jogadores de atualizar tokens. O menu respeita as permissões de atualização disponíveis no Owlbear.
- A configuração da biblioteca é apresentada apenas ao GM; qualquer jogador com permissão para atualizar o token pode executar as transformações vinculadas.

## Arquivos

- `public/manifest.json`: identidade e janela da extensão.
- `src/main.js`: biblioteca, menus de contexto, vínculo por token e animações.
- `src/style.css`: aparência da interface.
- `vite.config.js`: servidor de desenvolvimento.
