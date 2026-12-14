---
title: 如果强有效 ABC 猜想被证明
date: 2026-12-08 22:38:06
updated: 2026-12-08 22:38:06
path: /posts/ABC猜想与费马大定理
categories: '数学'
tags:
  - 数论
  - ABC 猜想
  - 费马大定理
  - LLM
  - Claude
description: '梳理 ABC 猜想的两种等价表述，展示如何用强有效 ABC 猜想一页纸初等推导 n≥6 的费马大定理，并从算术基本定理视角理解加法与素因数分解的深层冲突。'
draft: false
---
最近 [Levent Alpöge](https://alpo.ge/)（[X 原帖](https://x.com/__alpoge__/status/2130080183470411888) / [HN 讨论](https://news.ycombinator.com/item?id=50802204)）又爆出了一大串数论相关的证明。其中有 ABC 猜想，我看了一下，发现描述得很初等，和费马大定理一样，看起来有些“人畜无害”。我决定向 AI 学习一下到底怎么回事。

::note{title="ABC 猜想"}

形式一（有限例外）：互质的正整数 $a, b, c$ 满足 $a + b = c$。对任意 $\varepsilon > 0$，满足 $c > \operatorname{rad}(abc)^{1 + \varepsilon} $的三元组只有有限个。

形式二（常数有界）：对于任意 $\varepsilon > 0$, 存在一个常数 $K_\varepsilon$ 使得:

$$
c < K_\varepsilon \operatorname{rad}(abc)^{1+\varepsilon} \qquad
$$

这里 $\operatorname{rad}(n) = \prod_{p \mid n} p$，也就是 $n$ 的所有不同素因子的乘积。
::
坊间常说“ABC 猜想能一页纸秒杀费马大定理”，甚至剑桥大学的代数数论考试（[剑桥大学 Part III Paper 29, 2005, Q6](https://www.maths.cam.ac.uk/postgrad/part-iii/files/pastpapers/2005/Paper29.pdf)）里也出过类似的推导题：

假设 
$$
c < \operatorname{rad}(abc)^2 \qquad (\ \gcd(a,b)=1,\ a+b=c, K_1=1).
$$

这样即可简单使用初等方法证明出费马大定理在 $n \ge 6 $ 的情况下是成立的（高幂次的整数，不能拆成两个同幂次的整数）。 令 $a = x^n$、$b = y^n$、$c = z^n$，若 $x^n + y^n = z^n$ 有整数解，则

$$
z^n < \operatorname{rad}(x^ny^nz^n)^2 = \operatorname{rad}(xyz)^2 \le (xyz)^2 < z^6

$$

而 $n = 3, 4, 5$ 的情况，早有前人证明。因此费马大定理成立（误）。

相关链接：[ABC conjecture](https://en.wikipedia.org/wiki/ABC_conjecture) · [Fermat's Last Theorem](https://en.wikipedia.org/wiki/Fermat%27s_Last_Theorem) · [Wiles 论文](https://doi.org/10.2307/2118559)

## 给我们什么样的理解

从算术基本定理（又称正整数唯一分解定理），我们知道，每一个大于 1（单位元） 的数，要么是素数，要么可以被若干个素数的乘积表达；不考虑乘积顺序的话，分解方式是唯一的。

也就是说，我们可以通过素数的幂次（乘法）来表达更多的整数，但是如果同时使用加法，那一定会产生出新的素数。

如果强有效的 ABC 猜想能够成立的话，是很符合人类的直觉的，期待更精简的 lean4 证明发布。

### 研究 a + b = c，是在研究什么

1. 同一视角：将所有高次不定方程抽象为一个通用的代数结构；
2. 算术冲突：探寻乘法（素因数分解结构）与加法（线性平移）纠缠时的基本物理极限；
3. 定量回答两个不相同的质数幂乘积在数轴上的距离。

## 代数形式：Mason 定理

想起来该复习一些代数数论了，两年前学了点皮毛感觉大多数都还回去了。

复习完走之后看看 Mason 定理再更新。

AI，具身智能，，，什么时候直接改变物质世界的生产力呢？我能投入到这个改变的进程中去吗。
