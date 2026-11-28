---
title: 对下一代通用 Agent Harness 的思考
date: 2026-11-28 18:38:35
updated: 2026-11-28 22:39:24
path: /posts/thoughts-about-next-gen-general-agent-harness
categories: '技术杂谈'
tags:
  - Agent
  - Agent Harness
  - LLMs
  - KV Cache
description: '当模型能力继续提升，Agent Harness 是否也该足够 AI Native？从隐性约束、KV Cache 命中率到模型自治的上下文压缩，讨论 compact 与推理框架 Co-design 的可能方向。'
draft: false
---
当模型能力越来越强之后，人们将越来越多的东西交给 AI 进行处理。AI 模型还是运行在 Agent Harness 中，是不是 Agent Harness 本身也要变得足够 **AI Native** 呢，把更多东西交给 AI 决定呢？也就是说，**让 AI 能够控制 Agent Harness 本身**呢。

## 隐性约束与配置复杂度

因为我们知道，现在的 Agent Harness 做了很多让模型不知道的约束：

- **首先是系统提示词**，这不必多说，这是每一个 Agent Harness 固定写死的东西，但它对 AI 的发挥影响是超级大的。
- **其次是上下文的管理**。因为我们使用一个 Agent Harness，可能有不同的用户和不同的使用习惯；比如 AI 使用一个 Agent Harness 的话，可能就不太需要那么多的交互方式。但是如果是人使用一个 Agent Harness 的话，就会用到 By the way 功能、侧边栏对话功能、Fork 对话、撤回，以及需要一个消息队列去存储发送的消息。

当人想要打断 Agent 运行的时候，是要立即打断，还是等模型的这一个 step 输出完毕，还是等这一个回合全部输出完毕再打断？这些都是有非常非常多的选择。

有些模型或 Agent Harness 是这么做的：把这些复杂的配置都放在自己的设置里面，交给用户去设置。但是有一些非常细节的东西就不太好设置了，比如：

::note{title="难以交给用户配置的压缩细节"}

1. Agent Harness 到底是在上下文窗口的多少进行压缩？
2. 压缩的方式是怎么样的？
3. 压缩的提示词是什么样的？
4. 对压缩的处理，到底是要丢掉多少工具调用的结果？
5. 你的 `compact` 压缩，是让现在上下文即将满的 AI Agent 去做总结，还是让一个全新的、空白的、专门用于压缩的一次调用去进行总结？
::

这些东西都很复杂，可能每一个 Agent Harness 都不太一样。

## 通用 Agent Harness 的不变要素

当然，对于一个 Agent Harness 来说，最基础的肯定是要提供一些大家都公认的功能操作和体验。不过，Agent Harness 出来的时间其实很短，而且它和模型是 Co-design 的，变动还是挺大的。

但是，永远不会变的东西是什么呢？首先就是 **KV Cache 的缓存命中率**。不管在什么时候，缓存命中率都是非常重要的，特别是在 Coding Agent 或 Agent 场景中，Cache Hit 的利用率至关重要。Cache 能不能命中，会非常影响 AI 从服务端到客户端的整体工作效率。对于服务端来说，如果 Cache 没有命中，推理出一个 token 的代价会非常高；对于客户端来说，如果 Cache 没有命中，API 花费就会很贵，可使用的额度就会变少。

::important{title="第一优先级：KV Cache 命中利用率"}
因此可以说，不管是什么样的 Agent Harness，还是 Coding Agent、Personal Agent，KV Cache 的命中利用率都是第一位的。
::

除了 KV Cache 之外，还有什么是比较重要的呢？

1. **工具调用**：工具调用的实现是 Agent 必须要有的功能。
2. **Agent 生态**：一整个 Agent 生态，比如 Skills 和 MCP 这种大家公认默认都必须有的。
3. **标准 Agent 实践**：像 `AGENTS.md`、`hook`、`rules` 这些东西，也都是大家公认默认的标准 Agent 实践，对于一个通用 Agent harness 来说应该是要支持的。
4. **上下文管理**：为了保证 AI 的长期运行，上下文管理也是非常重要的。

## 上下文管理与模型自治

目前大多数 Agent Harness 采取的上下文管理方式是：一般默认在上下文窗口的 80% 处，由 harness 自动调用 `compact` 进行压缩；或者由 harness 提供一个显式命令，让用户手动调用 `compact` 命令进行压缩。

但是，最近随着模型能力越来越提升，我发现有一些比较新的实践方法。比如在使用美团的 longcat 2.5 处理长程任务时，我发现它会出现一种上下文截断的情况。比如说，当执行的轮次或 step 非常多时，它就会说：“哎呀，我的上下文快要满了，token 使用量很大了。”它会在 CoT 里面像这样表达。 :spoiler{text="当然，这很大程度上是幻觉，因为我运行它的 harness 并没有提供它运行的步数是多少，对吧？"}

另外，Google 的 Antigravity 提供的桌面端、网页端以及 CLI，都没有直接在默认的对话交互页面中显示当前的上下文是多少。当然，如果你想看当前上下文是多少，其实是可以看的，但他们没有把上下文显示作为用户界面（UI/UX）设计的一等公民。

也就是说，当用户直接使用 AI Agent 时，Google 的 Gemini 团队并不认为用户需要直接了解到当前的上下文窗口是多少。

就我的观点来看，首先，事实上现在的 harness 已经可以把上下文管理得非常好了。特别是在很多长程任务上，比如开一个 goal 或者一个 loop，模型就算使用了远超其百万上下文窗口的长度，也可以把工作做得很好。

> 既然这样，是不是可以把上下文管理的操作也暴露给模型，让它自己来做呢？

目前就有[一篇论文](https://arxiv.org/html/2611.34147)研究了 context-aware 的 agent harness，也就是说让模型自己去调用 `compact` 来进行上下文的压缩。他们在上下文预算 8k 到 512k token 在文档研究基准 OfficeQA Pro v2 做了实验。在短上下文预算（＜128k）的前提下，能够有效使用 Agent Harness 提供的压缩 API 的模型能做得更好，同时 token 花销更低。更长的上下文预算下 Model-driven compact 和 Harness-driven compact 也没有多少区别。说明把上下文压缩交给模型自己是可能，甚至可行的。

## Compact 与推理框架的 Co-design

当然，这也需要服务端和客户端的 Co-design。比如，推理框架是否能意识到模型进行了压缩？

::warning{title="压缩带来的 KV Cache 失效"}
因为压缩有一个问题，就是缓存不会命中新总结出来的内容，这些内容对于服务端来说就是新的。
::

那么，能否出现一个推理框架能够意识到 `compact`，并让 `compact` 的这部分内容也能命中 KV cache 缓存呢？

我感觉这其实是一个挺有价值的工作，但是我目前没有什么实现的思路。当然，现在已经有一篇相关的研究了。

::tip{title="一个可能的实现思路"}
一个思路是按 step 总结，同时复用前缀和后缀。这需要推理引擎支持后缀复用。
::
