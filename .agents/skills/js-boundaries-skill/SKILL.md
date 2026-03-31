---
name: js-boundaries-skill
description: js-boundariesに関する質問に答えるスキル。このツールを利用するとmardkown形式で、js-boundariesの設定例などが記載された公式ドキュメントにアクセスできます 。
---

# js-boundaries-skill

下記コマンドを実行して、js-boundariesに関するドキュメントをmarkdown形式で取得できます。

```bash
mdget https://www.jsboundaries.dev/docs/quick-start/
```

もしページのリンクをたどりクローリングをしたい場合は、下記のコマンドを実行してください。

```bash
mdget --extra-links https://www.jsboundaries.dev/docs/quick-start/
```

上記コマンドを実行した場合、リンク付きのドキュメントが取得されます。リンクをたどる場合には下記コマンドでリンク先の情報を取得してください
```
mdget --extra-links {リンク先url}
```

上記を繰り返すことで、js-boundariesに関するドキュメントをクローリングして取得できます。