# 盲评课堂的备份、核验与恢复

本工具维护课堂、词对、参与者和评分。内置词库与网页不在数据库中，图谱收藏、浏览器中的实验记录和明文访问凭证也不在备份中。使用 Python 3.10 或更高版本，在项目根目录运行下列命令，Windows 上也可将 `python` 换成 `py -3`。

## 课堂结束后备份

如果希望把最后一份答卷也纳入快照，先在教师端暂停收分。备份允许服务继续运行。直接复制正在使用的 SQLite 主文件有可能遗漏尚在 WAL 文件中的已提交内容。

```sh
python scripts/database.py verify
python scripts/database.py backup --out runtime/backups/lesson-01.sqlite3
python scripts/database.py verify --db runtime/backups/lesson-01.sqlite3
```

默认课堂库为项目中的 `runtime/classroom.sqlite3`。若启动服务时指定了 `--db`，请在 `backup` 和 `verify` 子命令之后指定同一路径。手动输入的相对路径从当前工作目录计算。每次备份使用新文件名，程序会创建尚不存在的父目录。

成功时命令输出 JSON。字段 `counts` 中的 `rooms`、`items`、`people` 和 `ratings` 分别统计全库课堂数、题目数、参与记录数和已填评分格数。失败时命令输出错误并返回非零退出码。核验结果不打印昵称、邀请码或评分明细。

工具在只读事务中固定数据库快照，通过 SQLite 备份 API 复制已提交的内容，整合为单个数据库文件。备份包含读取快照时仍有效的答卷，后续提交不会写入旧备份。核验通过后，可把生成的单个文件复制到自己控制的其他安全存储位置。在同一块硬盘上保留唯一副本无法防范硬盘损坏。

## 恢复时先保留原库

停止原服务，在对应终端按 Ctrl+C。先核验备份，恢复到一个新的路径，确认数量和样例答卷，再让服务使用新路径。

```sh
python scripts/database.py verify --db runtime/backups/lesson-01.sqlite3
python scripts/database.py restore --from runtime/backups/lesson-01.sqlite3 --db runtime/recovered-01.sqlite3
python scripts/database.py verify --db runtime/recovered-01.sqlite3
python run.py --db runtime/recovered-01.sqlite3 --open
```

如需继续使用恢复后的课堂，每次启动都应指定相同的 `--db` 路径。省略时服务将使用默认路径。回到原库只需停止当前服务，重新用原始路径启动。两个库各自接收的新评分不会自动合并。

若在一台新电脑上恢复，且默认位置尚无数据库文件，可以省略恢复命令中的 `--db`，先恢复再启动服务。在原库已存在的电脑上，默认恢复会被拒绝。**备份和恢复都只允许写入尚不存在的新文件**。零字节占位文件、目录、悬空符号链接、同名数据库的 -wal、-shm 或 -journal 文件都会导致拒绝。遇到冲突请改用新名称，不要手动移除仍在使用的日志文件。

## 核验的范围

- 对照本版课堂服务的建表语句，核对表、字段、约束以及额外的用户索引、视图和触发器。版本不同或结构发生变化时，请保留原件并用匹配版本打开。
- 对整个文件运行 SQLite 的 `integrity_check` 与 `foreign_key_check`，检查课堂题号连续性、题数范围和凭证摘要格式。写出前再次核验临时副本并比较四张表的行数。
- 结构核验不能证明文件来源，也不能判断评分本身是否真实。仅恢复可信的课堂备份。快照未加密，包含昵称、邀请码、评分和凭证摘要。不要上传到公开仓库、分发给学生或与软件包一同发布。
- 教师和学生只能凭原有访问凭证继续访问课堂。数据库仅保存凭证摘要，无法从快照取回明文。请另行妥善保管有效凭证。服务启动时的教师创建密钥也不在课堂快照中。

## 自动化验证

```sh
python -m unittest -v tests.test_database
```

测试使用独立临时文件，覆盖在线 WAL 备份与未提交事务、恢复后继续使用、损坏文件、结构或外键不匹配、重复输出、并发写入同一目标和无硬链接文件系统的中断清理。不会访问正式课堂数据。
