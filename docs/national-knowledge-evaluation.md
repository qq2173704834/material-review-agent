# 中文知识检索评测

10 份合成资料、30 个固定问题，其中 10 个使用同义改写。每题预先指定相关资料。该集合用于本地回归，人工复核标注另记。

| 方法   | 题量 | Recall@5 |   MRR |
| ------ | ---: | -------: | ----: |
| 关键词 |   30 |    0.700 | 0.700 |
| 混合   |   30 |    0.967 | 0.881 |

模型使用 Xenova/bge-small-zh-v1.5 的量化 ONNX 权重，固定版本 75c43b069aac4d136ba6bc1122f995fedcfd2781；按 CLS 池化并归一化，使用倒数排名融合。
该转换基于 BAAI/bge-small-zh-v1.5，原模型卡标注 MIT 许可；模型权重摘要由 scripts/fetch-embedding-model.mjs 校验。来源：[原模型卡](https://huggingface.co/BAAI/bge-small-zh-v1.5)、[固定版本转换模型卡](https://huggingface.co/Xenova/bge-small-zh-v1.5/tree/75c43b069aac4d136ba6bc1122f995fedcfd2781)。
默认采用关键词，配置 RAG_MODE=hybrid 后启用本地向量；加载失败自动回退。
结果来自项目合成资料和固定问题，不代表线上用户查询表现。
