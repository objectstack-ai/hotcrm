# HotCRM 功能清单(Feature Inventory)

> 本文档回答"这个系统有哪些功能",是测试、文档、分诊工作的共同参照(测试技能 #1043 是第一个消费方)。
> 依据仓库 `src/` 元数据逐项清点产出(参见 #1052),不是凭记忆或旧文档手写。
> **最后一次全量清点:2026-08-07**(#1052 / #1055)。这是一个事件日期,不是新鲜度声明:
> 下方"总览统计(清点时点)"的每个数字,都是那一刻从 `src/` 数出的读数,此后没有再全量重数过。
> 各行则按下文"锚点即真相"规则逐条增量维护,而增量维护不移动这个日期——只有下一次全量清点才移动它。
> 手工把总览统计改写成今天的树并不是清点:那只是用一个没有依据的新读数,换掉一个诚实的旧读数。

## 使用与维护规则

- **编号是稳定的**:每个功能点有一个 `域前缀-三位数` 编号(如 `LEA-004`)。编号只增不改——
  功能被移除时保留行并标注"已移除 (#issue)",新功能追加在所在域的末尾,**不要重排**。
- **锚点即真相**:每行的实现锚点指向定义该功能的源文件。当本文与源码冲突时,以源码为准,
  并请顺手修订本文(单独的 docs PR 或与实现同 PR 均可)。
- **一行一个功能点**:名称 + 一句话描述 + 锚点。设计细节、历史沿革请查锚点文件内注释,
  或 `src/docs/`(业务规则手册)与 `docs/ARCHITECTURE.md`。

## 域前缀索引

| 前缀 | 业务能力域 | 前缀 | 业务能力域 |
| --- | --- | --- | --- |
| LEA | 线索 | KB | 知识库 |
| ACC | 客户与联系人 | MKT | 营销活动 |
| OPP | 商机与管道 | FCT | 预测与销售业绩 |
| QUO | 报价(CPQ 与产品目录) | ACT | 任务与活动 |
| CON | 合同 | APR | 审批 |
| SVC | 服务与 SLA | PRM | 权限与共享 |
| ORD | 销售订单 | ADM | 管理与设置 |
| EXP | 费用报销 | PSA | 项目交付(开票) |

## 总览统计(清点时点)

17 个业务对象(`crm_*`,含 4 个联结/明细对象)· 21 个流程文件(23 个流程定义)·
26 个已注册 action · 14 个视图文件 · 8 个页面 · 5 个仪表板 · 10 个报表 ·
9 个数据集(语义层)· 6 个 profile · 9 条共享规则 · 12 个扁平岗位 · 6 个 AI 技能 ·
4 种语言 · 3 个导入映射 · 19 个种子数据集。

---

## LEA — 线索

| 编号 | 功能 | 说明 | 实现锚点 |
| --- | --- | --- | --- |
| LEA-001 | 线索对象 | 未鉴定潜客档案(`crm_lead`):身份/公司/鉴定/转化/查重等 10 个字段组,1–5 整星评分,私有共享 | `src/sales/objects/lead.object.ts` |
| LEA-002 | 线索状态机 | `new → contacted → qualified → unqualified → converted` 转换表(warning 级),converted 为终态、unqualified 可回 new | `src/sales/objects/lead.object.ts`(validations) |
| LEA-003 | 失格原因强制 | status=unqualified 必填 `disqualification_reason`;以 duplicate 失格必须指定幸存记录且人工确认 | `src/sales/objects/lead.object.ts`(validations) |
| LEA-004 | 自动线索评分 | 未显式给分时按企业邮箱/电话/职位/行业/规模/营收加权计算 rating(1–5 整星) | `src/sales/objects/lead.hook.ts`(`lead_automation`) |
| LEA-005 | 线索受理队列与派单 | 平台所有权队列(ADR-0142,#2395):`lead_intake` 队列成员为 `sales_rep`;分配规则 `lead_intake_assignment` 把无主线索按"未结线索最少"(least_loaded,未转化且非 Unqualified)派给成员,无成员时线索无主留在队列里,成员点「认领」接手 | `src/sales/queues/lead.queue.ts`、`src/sales/assignment-rules/lead.assignment-rule.ts` |
| LEA-006 | Web-to-Lead 公开表单 | 匿名表单 `/forms/contact-us`(`allowAnonymous`),hook 补访客默认值并剥离伪造的转化/归属/查重字段 | `src/sales/forms/lead.form.ts`(`form` 项 `crm_lead.web_to_lead`,#2843)+ `src/sales/objects/lead.hook.ts` |
| LEA-007 | 规范化与软性查重 | 邮箱小写化、公司名归一化(`company_normalized`);插入时按邮箱先查联系人后查线索,命中标 `suspected` | `src/sales/objects/lead.hook.ts`(`lead_duplicate_check`) |
| LEA-008 | 已转换线索锁定 | 转化后除叙述字段外冻结,引用字段置空按"链接不可清除"报错(级联删除误报修复) | `src/sales/objects/lead.hook.ts`(`lead_automation`) |
| LEA-009 | 鉴定合格自动建任务 | status 变为 qualified 时自动创建 +2 天到期的 high 跟进任务给线索 owner | `src/sales/objects/lead.hook.ts`(`lead_automation`) |
| LEA-010 | 线索转化向导 | 屏幕流:账户按归一化名去重复用、联系人按邮箱去重、可选建商机、回写转化字段并通知操作者 | `src/sales/flows/lead-conversion.flow.ts` + `src/sales/actions/lead.actions.ts`(`convert_lead`) |
| LEA-011 | 新线索路由 SLA | 新建即路由:热线索(rating≥4)1 天跟进期限并发热线索告警,普通线索 3 天 | `src/sales/flows/lead-assignment.flow.ts` |
| LEA-012 | 排定跟进 | 屏幕流收集下一步动作/到期日/类型/优先级,创建任务并同步线索 `next_followup_date` | `src/sales/flows/schedule-followup.flow.ts` + `src/sales/actions/lead.actions.ts`(`schedule_followup`) |
| LEA-013 | 批量加入活动 | 列表多选批量动作(逐行分派):每行以调用者身份启动 `campaign_lead_member_enroll` 流程,去重后插入活动成员(记录选择器选活动);无活动成员创建权的 profile 不显示该动作,服务端也拒绝(400 `FLOW_FAILED`) | `src/sales/actions/lead.actions.ts`(`create_campaign`)+ `src/marketing/flows/campaign-member-enroll.flow.ts` |
| LEA-014 | 线索列表视图族 | 默认列表 + 7 个具名视图:我的/热线索/高优/疑似重复/状态看板/日历/卡片 | `src/sales/views/lead.view.ts` |
| LEA-015 | 线索表单族 | 已移除 (#2725):6 个布局展示表单(分 tab 详情/转化向导/分栏/抽屉/弹窗/条件示范)控制台没有任何入口能打开,已删除;新建与编辑对话框用默认 `form`,公开表单见 LEA-006 | `src/sales/views/lead.view.ts` |
| LEA-016 | 线索详情页 | 平台默认记录页,不再有自写页(#2382;两条重复提示按 #2740 随页删除,「重复线索管理」分组排第二(紧接身份信息)并默认展开,显示重复状态与重复的那条记录,转化时疑似重复照样提醒、已确认重复照样拒绝);要点条、状态 path、明细、相关列(未完成任务)、时间线均由对象元数据派生,页头动作按 `order` 排序 | `src/sales/objects/lead.object.ts` |
| LEA-017 | AI 线索鉴定技能 | 按 BANT 四维打 0–100 分并给下一步建议;≥70 且经人工确认才调用转化动作 | `src/sales/skills/lead-qualification.skill.ts` |
| LEA-018 | 线索导入 | CSV/XLSX 导入映射,按 email upsert,状态/来源/行业同义词表;owner 留空归导入者 | `src/sales/mappings/lead_import.mapping.ts` |
| LEA-019 | 线索分析 | `lead_metrics` 数据集 + "线索互动月份×来源"矩阵报表 | `src/sales/datasets/lead.dataset.ts` + `src/sales/reports/lead.report.ts` |

## ACC — 客户与联系人

| 编号 | 功能 | 说明 | 实现锚点 |
| --- | --- | --- | --- |
| ACC-001 | 客户对象 | 公司主档(`crm_account`):类型/行业/财务、客户成功字段(tier/segment/health_score/续约)、logo/品牌色/地理位置,启用附件 | `src/sales/objects/account.object.ts` |
| ACC-002 | 客户名唯一与匹配键 | `name` 租户内唯一;hook 维护 `name_normalized`(小写+折叠空白)作为线索转化的账户去重键 | `src/sales/objects/account.object.ts` + `src/sales/objects/account.hook.ts` |
| ACC-003 | 区域派生 | 从 `billing_address.country` 投影扁平列 `billing_country`(大写 trim),并按唯一映射表分类为 `territory` 选择列表(`na`/`emea`/`other`),供区域共享规则下推过滤 | `src/sales/objects/_territory.ts` + `src/sales/objects/account.hook.ts` |
| ACC-004 | 客户保护 | 网址须以 http(s) 开头、营收非负;仍被任何商机(开放或已关闭)或已激活合同引用的 customer 禁止删除(409 `DELETE_RESTRICTED`,提示改为停用) | `src/sales/objects/account.hook.ts` |
| ACC-005 | 客户活动时钟 | `last_activity_date` 由多路写入:owner/type 变更、held 事件与完成任务冒泡、工单解决;是流失分析的信号源 | `src/sales/objects/account.hook.ts` 等 |
| ACC-006 | 客户列表视图族 | 默认列表 + 卡片/地图/大客户/我的/风险共 6 个 tab(续约视图随 #1181 删除,续约队列在合同上);批量改 tier、转移 owner、批量删除 | `src/sales/views/account.view.ts` |
| ACC-007 | 客户工作台 | 已移除 (#2740):ADR-0047 接口页随维护者的自定义页清理删除,内容无需迁移:行列与 All Accounts 视图相同,行业(带计数)/类型/负责人三个快速筛选在 Enterprise Accounts 视图上 | `src/sales/views/account.view.ts` |
| ACC-008 | 客户详情页 | 无自定义记录页(#2382 删除 slotted 页与 chatter):平台默认记录页,时间线即 Activity | 对象元数据 `src/sales/objects/account.object.ts` |
| ACC-009 | 联系人对象 | 自然人档案(`crm_contact`):masterDetail 挂客户(删客户级联删联系人),email 租户内唯一,头像、汇报关系、沟通偏好 | `src/sales/objects/contact.object.ts` |
| ACC-010 | 联系人完整性 | 邮箱小写化并全局查重;被开放商机/未结报价/激活合同引用的联系人禁止删除 | `src/sales/objects/contact.hook.ts` |
| ACC-011 | 设为主联系人 | 记录/行菜单 script 动作,置 `is_primary: true` | `src/sales/actions/contact.actions.ts`(`mark_primary`) |
| ACC-012 | 发送邮件 | 收集主题/正文,写入 `sys_email` 队列 + `sys_activity` 时间线,并更新联系人/客户互动时间;email_opt_out 时隐藏 | `src/sales/actions/contact.actions.ts`(`send_email`) |
| ACC-013 | 联系人欢迎通知 | 新建联系人(未退订)时通知其 owner(inbox+email) | `src/sales/flows/contact-welcome.flow.ts` |
| ACC-014 | 联系人列表视图 | 按客户分组的默认列表(头像列)、头像封面的名录 gallery、主联系人过滤视图 | `src/sales/views/contact.view.ts` |
| ACC-015 | 客户/联系人导入 | 两个 CSV 映射:客户按 name upsert(支持同文件父客户自解析)、联系人按 email upsert(须先有客户);owner 按邮箱 lookup | `src/sales/mappings/account_import.mapping.ts` + `src/sales/mappings/contact_import.mapping.ts` |
| ACC-016 | AI Customer 360 技能 | 聚合客户、工单、商机与知识文章,产出"客户快照/进行中工作/风险与备注"三段式档案 | `src/sales/skills/customer-360.skill.ts` |
| ACC-017 | AI 邮件起草技能 | 基于真实联系人数据起草个性化邮件(两个主题行变体),展示草稿后交人工发送 | `src/sales/skills/email-drafting.skill.ts` |
| ACC-018 | 客户分析 | `account_metrics`/`contact_metrics` 数据集、行业×类型矩阵报表、客户流失信号联合报表(30/60/90 天静默窗口) | `src/sales/datasets/account.dataset.ts`、`src/sales/reports/account.report.ts`、`src/sales/reports/churn.report.ts` |

## OPP — 商机与管道

| 编号 | 功能 | 说明 | 实现锚点 |
| --- | --- | --- | --- |
| OPP-001 | 商机对象 | 管道交易(`crm_opportunity`):必填名称/客户/金额/阶段/关闭日,主联系人级联筛选,竞争对手、赢/输单原因,启用附件 | `src/sales/objects/opportunity.object.ts` |
| OPP-002 | 七阶段状态机 | `prospecting → … → negotiation → closed_won/closed_lost` 转换表;closed_won 必填 win_reason、closed_lost 必填 loss_reason | `src/sales/objects/opportunity.object.ts`(validations) |
| OPP-003 | 阶段驱动派生 | 阶段是唯一真值源:自动同步 `probability`、`expected_revenue`(金额×概率)、`forecast_category`(pipeline/best_case/commit/closed/omitted) | `src/sales/objects/opportunity.hook.ts`(`opportunity_lifecycle`) |
| OPP-004 | 阶段龄时钟 | 阶段变更即重置 `stage_entry_date`,公式列 `days_in_stage` 展示停留天数(停滞扫描按存储列过滤) | `src/sales/objects/opportunity.hook.ts` + `src/sales/objects/opportunity.object.ts` |
| OPP-005 | 已关闭商机冻结 | 关闭后除叙述与审批字段外禁改;赢单未给关闭日时自动补今天 | `src/sales/objects/opportunity.hook.ts` |
| OPP-006 | 赢单后置动作 | 赢单后把客户 type 升级为 customer,并创建 +3 天到期的"激活新客户"任务 | `src/sales/objects/opportunity.hook.ts`(`opportunity_promote_account`) |
| OPP-007 | 商机行项目与金额汇总 | 明细对象(`crm_opportunity_line_item`,受父控共享、删商机级联):从原始列重算并回写商机 `amount`,已关闭商机跳过、空行集不清零 | `src/revenue/objects/opportunity_line_item.object.ts` + `.hook.ts` |
| OPP-008 | 行项目价格填充 | 选择产品即填充 `list_price`,插入时空 `unit_price` 默认为目录价(不覆盖已谈判价);商机/报价行共用一份工厂;一次保存的多行新增由钩子一次成批处理 | `src/revenue/objects/_line-item-price-fill.ts` |
| OPP-009 | 销售管道看板 | `pipeline_kanban`:按阶段分列、列头按金额汇总、拖拽推进、640px 抽屉,排除已关闭交易;#1259 起入口是商机列表页的 "Sales Pipeline" 标签页,侧边栏不再单列一行 | `src/sales/views/opportunity.view.ts`(`listViews.pipeline_kanban`) |
| OPP-010 | 商机视图族 | 默认"Open Deals" + 我的/全量/关闭日日历/timeline/卡片/停滞(按阶段龄排序)/本季关单(预测类别+季度窗口)共 9 个 tab | `src/sales/views/opportunity.view.ts` |
| OPP-011 | 批量更新阶段 | 声明式写入(`operation: 'update'`,无脚本体),每条一次调用(操作声明在 `selection` 位置,逐条派发):按调用人的权限和审批锁定逐条执行或拒绝,结果框逐条计数、逐条说明原因;只提供进行中阶段,成交/失败在记录页单条完成(#2586–#2589);对商机无编辑权的人不显示按钮 | `src/sales/actions/opportunity.actions.ts`(`mass_update_stage`) |
| OPP-012 | 克隆商机 | 复制客户/联系人/金额/来源等为新 prospecting 商机,关闭日重置为 +90 天 | `src/sales/actions/opportunity.actions.ts`(`clone_opportunity`) |
| OPP-013 | 停滞商机日扫描 | 每日 07:30 扫描阶段停留 >14 天的开放商机:通知 owner 并幂等创建 +2 天跟进任务 | `src/sales/flows/opportunity-stagnation.flow.ts` |
| OPP-014 | 大单赢单告警 | 金额 ≥$100K 的商机赢单时通知 owner(防重发) | `src/sales/flows/opportunity-won-alert.flow.ts` |
| OPP-015 | 私密商机 | `is_private` 标记的交易经 RLS 仅对 owner 可见,即使读方持全组织读权限 | `src/sales/profiles/sales-manager.profile.ts`、`src/sales/profiles/marketing-user.profile.ts`(RLS) |
| OPP-016 | 商机详情页 | 平台默认记录页,不再有自写页(#2382;两条审批提示按 #2686 删除,送审中的大单由平台原生审批栏与审批卡片说明当前步骤、在等谁、批准/驳回或撤回);产品明细为正文表格(由 `fieldGroups` 的 `line_items` 组放置),相关列含报价/未完成任务;参考栏已删除 | `src/sales/objects/opportunity.object.ts`(`highlightFields`、`fieldGroups`)、`src/sales/flows/opportunity-approval.flow.ts` |
| OPP-017 | 商机分析 | `opportunity_metrics` 数据集(win_rate 派生比率、跨对象行业维度)+ 阶段/按人赢单/管道覆盖矩阵/漏斗 4 个报表 | `src/sales/datasets/opportunity.dataset.ts` + `src/sales/reports/opportunity.report.ts` |

## QUO — 报价(CPQ 与产品目录)

| 编号 | 功能 | 说明 | 实现锚点 |
| --- | --- | --- | --- |
| QUO-001 | 报价对象 | 正式报价单(`crm_quote`):QTE-{0000} 自动编号,定价字段组(subtotal/discount/tax/shipping/total),条款与双地址,启用附件 | `src/revenue/objects/quote.object.ts` |
| QUO-002 | 报价状态机 | `draft → in_review → presented → accepted/rejected/expired`;accepted/expired 终态,rejected 可回 draft 重报 | `src/revenue/objects/quote.object.ts`(validations) |
| QUO-003 | 报价默认与冻结 | 未给失效日时默认 `quote_date + 30 天`(字段自身的 `defaultValue`,不由 hook 盖戳);accepted/expired 后除内部备注外禁改,明细行随之冻结 | `src/revenue/objects/quote.object.ts`(`expiration_date`)+ `src/revenue/objects/quote.hook.ts`(`quote_workflow`)、`src/revenue/objects/quote_line_item.hook.ts`(`quote_line_item_freeze`、`quote_line_item_freeze_update`) |
| QUO-004 | 从商机生成报价 | 屏幕流收集名称/有效期/折扣,把商机产品明细逐行复制为报价明细(小计由明细汇总;无明细时按商机金额),并把早期阶段商机推进到 proposal | `src/revenue/flows/quote-generation.flow.ts` + `src/sales/actions/opportunity.actions.ts`(`generate_quote`) |
| QUO-005 | 接受报价→订单;合同按需起草 | status 变 accepted 时创建 draft 订单(复制表头与全部明细,每份报价一张,`crm_sales_order.crm_quote` 指向来源报价);不再自动起草合同:订单上的 Draft Contract 起草同一份合同(12 个日历月,合同额=订单总价)并挂到订单;两条随包流程管理员可开关:建订单默认开,自动起草合同默认关(开启即恢复旧行为);以系统身份写入,销售代表也能拿到 (#2558) | `src/revenue/flows/quote-accepted-order.flow.ts`、`src/revenue/flows/quote-accepted-contract-draft.flow.ts`、`src/sales/flows/sales-order-draft-contract.flow.ts`、`src/sales/flows/_contract-draft.ts` |
| QUO-006 | 接受报价→商机赢单 | 与起草合同相互独立的另一个 hook,以接受者本人身份:关联商机置 closed_won、补关闭日与 `win_reason='quote_accepted'`;商机被审批锁住时接受本身即被拒绝(`quote_workflow`);接受者不能编辑或打不开该商机时接受被拒绝(#3286),同一次保存更改或清空商机也被拒绝(#3287);同一商机已有已接受报价或商机为 Closed Lost 时,人的接受被拒绝并写明那份报价(`quote_one_accepted`,#3256) | `src/revenue/objects/quote.hook.ts`(`quote_on_accepted`、`quote_accept_opportunity`、`quote_one_accepted`) |
| QUO-007 | 报价行项目与总额汇总 | 明细对象(`crm_quote_line_item`,受父控、删报价级联,行合计 = 扣除本行折扣后的金额,行项目不单独计税):重算 subtotal/discount_amount/total_price 回写报价,已结报价跳过 | `src/revenue/objects/quote_line_item.object.ts` + `.hook.ts` |
| QUO-008 | 报价自动过期 | 每日 01:00 把过了 `expiration_date` 的未结报价置 expired | `src/revenue/flows/quote-expiration.flow.ts` |
| QUO-009 | 报价视图 | 状态看板(按 total_price 汇总)、报价日→失效日日历、总额汇总列表、卖方与归属公司不一致的清单(#3068,订单、开票申请、发票同有) | `src/revenue/views/quote.view.ts` |
| QUO-010 | 产品目录对象 | `crm_product`:PRD-{0000} 编号、SKU 租户唯一、类别/产品族、定价(目录价/成本)、图片与 PDF datasheet,全组织可读 | `src/revenue/objects/product.object.ts` |
| QUO-011 | 产品目录保护 | `list_price ≥ cost` 硬校验、SKU 自动大写;被任何行项目引用的产品禁删(用 `is_active=false` 退役) | `src/revenue/objects/product.hook.ts` |
| QUO-012 | 产品视图 | 按类别分组列表、产品图封面 gallery 目录 | `src/revenue/views/product.view.ts` |
| QUO-013 | 产品分析 | `product_metrics` 数据集(按类别的数量与目录价汇总) | `src/revenue/datasets/product.dataset.ts` |
| QUO-014 | 报价折扣审批 | 报价单自身折扣或任一明细行折扣超过 30% 时,提交审核即交销售经理审批(提交人不能审批自己的报价,无人可批时交管理员);审批期间报价单及其明细行由平台锁定;批准记下已批准折扣后才能变为已提交(打印、编辑、API 同一道关),驳回或撤回回到草稿;不超过 30% 的报价不发起审批 (#2751, REQ-0013) | `src/revenue/flows/quote-discount-approval.flow.ts` + `src/revenue/objects/quote.object.ts`(`discount_approval_before_presented`)+ `src/sales/objects/_thresholds.ts`(`QUOTE_DISCOUNT_APPROVAL_PERCENT`) |

## CON — 合同

| 编号 | 功能 | 说明 | 实现锚点 |
| --- | --- | --- | --- |
| CON-001 | 合同对象 | 法律协议(`crm_contract`):合同名称即标题(#2746),CTR-{0000} 编号并列显示、选择器里写在名称下方,必填名称/客户/联系人/期限/起止日/合同额,起草的合同带来源订单或报价的名称,签署与计费字段,共享随所属客户(`controlled_by_parent`),启用附件 | `src/sales/objects/contract.object.ts` |
| CON-002 | 合同状态机 | `draft → in_approval → activated → expired/terminated`;两个终态,续约=新建合同而非复活旧行 | `src/sales/objects/contract.object.ts`(validations) |
| CON-003 | 期限一致性校验 | 起止日与 `contract_term_months` 偏差 >1 个月即拒绝;激活后禁止缩短 `end_date`(应走终止/变更) | `src/sales/objects/contract.hook.ts`(`contract_validation`) |
| CON-004 | 激活后置动作 | 激活的同一次写入补 `signed_date`(如未填,计费推送因此带上该日期),随后把客户升级为 customer | `src/sales/objects/contract.hook.ts`(`contract_signed_date_stamp`、`contract_on_activation`) |
| CON-005 | 合同自动过期 | 每日 00:00 把过了 `end_date` 的 activated 合同置 expired 并通知 owner | `src/sales/flows/contract-expiration.flow.ts` |
| CON-006 | 续约提醒与自动续约 | 每日 08:00 按每份合同的 `renewal_notice_days` 幂等创建续约任务并通知;`auto_renewal` 合同自动开出续约商机(proposal,金额=合同额) | `src/sales/flows/contract-renewal.flow.ts` |
| CON-007 | 合同视图 | 到期日日历、合同期 gantt、按客户分组的季度 timeline、按最快到期排序的列表、卖方与归属公司不一致的清单(#3068,订单、开票申请、发票同有) | `src/sales/views/contract.view.ts` |
| CON-008 | 卖方公司 | 报价、订单、合同、开票申请和发票带「卖方公司」(`seller_company`,指向类型为公司的业务单元),仅在多家公司的集团里显示和填写,默认取记录所属公司,开票申请和发票沿用来源单据;不能选集团顶层单元和已停用的公司;订单离开草稿后与金额一起锁定;打印的报价和合同写卖方全称和税号,不属于任何公司的单据写组织名称;报价接受、合同激活时把两者复制到单据上;不影响谁能看到记录 (#3066) | `src/sales/objects/_seller-company.ts`、`src/sales/pages/_seller-lines.ts` |

## ORD — 销售订单

| 编号 | 功能 | 说明 | 实现锚点 |
| --- | --- | --- | --- |
| ORD-001 | 订单对象 | 客户本次买了什么(`crm_sales_order`,REQ-0010):SO-{0000} 编号,名称即标题,挂在客户下(`controlled_by_parent`),可选关联合同,客户采购单号,可空且在公司内唯一的外部编号,报价单同款的价格字段与付款条款,发货状态与发货日期(只供阅读),启用附件 | `src/sales/objects/sales_order.object.ts` |
| ORD-002 | 订单行 | `crm_sales_order_line`,与报价单明细相同的十个字段;产品可选,没有产品时手填产品标题与销售单价;选了产品则带出名称与标价、销售单价默认取标价 | `src/sales/objects/sales_order_line.object.ts`、`src/sales/objects/sales_order.hook.ts`(`sales_order_line_fill`、`sales_order_line_number`) |
| ORD-003 | 订单状态机 | `draft → confirmed → completed`,已确认可退回草稿,草稿/已确认可取消;已完成与已取消为终态 | `src/sales/objects/sales_order.object.ts`(validations) |
| ORD-004 | 合计随订单行 | 小计 = 各行之和,在订单行的同一次写入里重算;折扣金额与总金额由小计、折扣、税额、运费推出 | `src/sales/objects/sales_order.hook.ts`(`sales_order_total_rollup`、`sales_order_workflow`) |
| ORD-005 | 订单行锁定 | 订单离开草稿后,用户不能增删改订单行(先退回草稿);已确认订单的订单行列表不再提供"新建" | `src/sales/objects/sales_order.hook.ts`(`sales_order_workflow`)、`src/sales/objects/sales_order_line.object.ts`(`userActions`) |
| ORD-006 | 订单视图与导航 | 全部订单、订单看板、待发货;销售应用"销售"分组与订单与回款应用"订单、合同与客户"分组中的"订单";客户与合同页面的订单列表 | `src/sales/views/sales_order.view.ts`、`src/sales/apps/crm.app.ts`、`src/sales/index.ts` |
| ORD-007 | 项目关联订单 | 项目可选填写它交付的销售订单(`crm_project.crm_sales_order`,与合同并列,从项目的客户下选);订单页面列出它的项目,随项目交付模块停用而消失;项目经理只读全部订单与订单行,项目成员看不到这个字段 | `src/psa/objects/project.object.ts`、`src/sales/profiles/project-manager.profile.ts`、`src/sales/profiles/project-member.profile.ts`、`src/sales/profiles/_psa-grants.ts` |
| ORD-008 | 订单生命周期按钮 | 订单页面与订单列表行菜单上的确认订单(草稿→已确认)、完成订单(已确认→已完成)、取消订单(草稿/已确认→已取消):每个只在该变更允许时出现,先弹确认框说明后果,以调用者身份写状态,仍由状态机与订单钩子判定;不能编辑订单的人看不到;已确认退回草稿无按钮,状态字段暂仍可编辑,待平台提供只能由动作修改的字段后改为只读 (#2716) | `src/sales/actions/sales_order.actions.ts` |
| ORD-009 | 取消订单的条件与通知 | 取消必须填写取消原因(按钮、API、导入一致,空格和先前写好的都不算),取消后不能修改,管理员可以更正但不能清空,只判定变为已取消的那次保存,此前已取消的订单不受影响;启用订单与回款模块时,还有有效发票(已开具,或红冲未登记)的订单拒绝取消并写出金额;已确认的订单取消后通知所有应收会计:原因、取消人、已回款、未办结的开票申请 (#3278) | `src/sales/objects/sales_order.object.ts`(`cancel_reason_required`) + `src/sales/objects/sales_order.hook.ts`(`sales_order_workflow`) + `src/o2c/extensions/sales-order.extension.ts`(`cancel_with_invoices`) + `src/o2c/flows/sales-order-cancelled-notice.flow.ts` |

## SVC — 服务与 SLA

| 编号 | 功能 | 说明 | 实现锚点 |
| --- | --- | --- | --- |
| SVC-001 | 工单对象 | 支持工单(`crm_case`):CASE-{00000} 租户内唯一编号,四档优先级、七状态、来源渠道,启用附件;无父工单,也无客户签名/评分/反馈字段 | `src/service/objects/case.object.ts` |
| SVC-002 | 工单状态机 | 每个开放状态都可达 escalated 与 closed;resolved/closed 可重开;关闭必填 resolution | `src/service/objects/case.object.ts`(validations) |
| SVC-003 | SLA 时限计算 | 每张工单首次落库时按「优先级 × 账户 tier」矩阵写 `sla_due_date`(日历小时;critical 各 tier 均 4 小时) | `src/service/objects/case.hook.ts`(`case_sla_defaults`)、`src/service/objects/_case-sla.ts` |
| SVC-004 | 优先级排序落地 | `priority_rank`(critical=4…low=1,未知=0)供队列按紧急度排序,与任务侧哨兵一致 | `src/service/objects/case.hook.ts` |
| SVC-005 | Web-to-Case 公开表单 | 匿名表单 `/forms/support`;hook 判定访客提交,补默认值并剥离 owner/升级/关闭/内部备注字段 | `src/service/forms/case.form.ts`(`form` 项 `crm_case.web_to_case`,#2843)+ `src/service/objects/case.hook.ts` |
| SVC-006 | 关闭指标 | 关闭时打 `closed_date` 并计算 `resolution_time_hours`;`is_closed` 由状态派生 | `src/service/objects/case.hook.ts` |
| SVC-007 | Critical 即时升级 | record 流(update+create 孪生):critical 工单自动标升级、置 escalated、通知升级前的 owner(critical 级);这次写入触发 `case_escalation_reassign`,把工单交给 `service_manager` 岗位中负载最轻的人(岗位无人时保留原 owner),原 owner 记入 `escalated_from` 并保留只读 | `src/service/flows/case-escalation.flow.ts` + `src/service/objects/_case-assignment.ts` |
| SVC-008 | SLA 每小时违约扫描 | 过期未结工单标 `is_sla_violated`、升级并通知 owner(topic `case_sla_breach`) | `src/service/flows/case-sla-monitor.flow.ts` |
| SVC-009 | 升级派发跟进任务 | 升级时的唯一任务产出点:给客户负责人创建次日到期的 urgent 跟进任务;关闭工单时把仍未完成的升级跟进任务置为已完成;解决时更新客户活动时钟(后两者各为独立 hook,以 system 身份写入) | `src/service/objects/case.hook.ts`(`case_status_side_effects`、`case_close_escalation_task`、`case_resolution_account_activity`) |
| SVC-010 | 手动升级/关闭工单 | 两个屏幕流动作:升级必填原因并置 critical;关闭必填解决方案(系统身份写只读生命周期字段) | `src/service/flows/case-actions.flow.ts` + `src/service/actions/case.actions.ts` |
| SVC-011 | CSAT 关单回访 | **已移除 (#1428)**:曾在工单关闭 1 天后通知 owner 联系客户记录满意度评分。它唯一喂养的 `crm_case.customer_rating` / `customer_feedback` 从来没有任何输入面,两个字段与本流程一并按 ADR-0049 enforce-or-remove 退役 | 已删除 |
| SVC-012 | 首次响应打戳 | 工单上出现任何一条 held 互动事件时,自动补 `first_response_date`(SLA 首次响应指标) | `src/sales/objects/event.hook.ts`(`event_activity_bubble`) |
| SVC-013 | 工单视图族 | 默认按优先级序排 + 状态看板(抽屉)/SLA 日历/timeline/已升级/SLA 风险/我的未结共 7 个 tab | `src/service/views/case.view.ts` |
| SVC-014 | 工单详情页 | 平台默认记录页,不再有自写页(#2382;SLA 违约提示按 #2740 随页删除,违约看始终展开的「SLA 与优先级」分组里的 SLA 违反,要点条保留 SLA 到期);要点条、全状态 path、相关列(未完成任务)、时间线由对象元数据派生 | `src/service/objects/case.object.ts` |
| SVC-015 | 工单升级共享 | critical 未结工单自动共享给 service_manager(可编辑)与 service_director(只读) | `src/service/sharing/case.sharing.ts` |
| SVC-016 | 工单时间线里程碑 | 声明式里程碑:escalated/resolved/closed 三个状态转换自动发时间线条目 | `src/service/objects/case.object.ts`(activityMilestones) |
| SVC-017 | AI 工单分诊技能 | 只读技能:建议优先级并给出唯一驱动理由,把用户指向升级/关闭按钮(刻意无变更工具) | `src/service/skills/case-triage.skill.ts` |
| SVC-018 | 服务分析 | 服务仪表板(60s 刷新、SLA 达标仪表盘、10 widget)+ `case_metrics` 数据集 + 状态×优先级/SLA/开单日矩阵 3 个报表 | `src/service/dashboards/service.dashboard.ts`、`src/service/datasets/case.dataset.ts`、`src/service/reports/case.report.ts` |
| SVC-019 | 工单受理队列与认领 | 平台所有权队列(ADR-0142,#2395):`case_intake` 队列成员为 `service_agent`;分配规则 `case_intake_assignment` 把无主工单按"未结工单最少"派给成员,无成员时停在队列里、显示在「未分派 — 待分诊」;成员在记录头部点控制台自带的「认领」,只写负责人(裁定 A);积压回填脚本 `scripts/backfill-intake-queue.ts` | `src/service/queues/case.queue.ts`、`src/service/assignment-rules/case.assignment-rule.ts` |

## KB — 知识库

| 编号 | 功能 | 说明 | 实现锚点 |
| --- | --- | --- | --- |
| KB-001 | 知识文章对象 | `crm_knowledge_article`:KA-{0000} 编号,全组织可读,分类/多选标签/语言标记,受众开关(public/internal),可回链来源工单 | `src/service/objects/knowledge_article.object.ts` |
| KB-002 | 审核发布生命周期 | `draft → in_review → published → archived`,`archived → published` 重新上架是承认的合法回路 | `src/service/objects/knowledge_article.object.ts` |
| KB-003 | 发布门槛 | 无正文禁止发布(error);无摘要发布告警(摘要供搜索结果与 AI 引用) | `src/service/objects/knowledge_article.object.ts`(validations) |
| KB-004 | 发布时间戳 | 首次发布写 `published_at`(重新上架不重置,导入可带历史日期);`last_reviewed_at` 只在发布或内容编辑(标题/摘要/正文/分类/标签/受众/语言/关联工单)时刷新,读者投票与改 owner 不算复审;系统写入自带的日期保留 | `src/service/objects/knowledge_article.hook.ts` |
| KB-005 | 参与度指标 | `helpful_count`/`not_helpful_count` 只读计数字段,由 `article_feedback_metrics_refresh` 按 `crm_article_feedback` 记录重新统计(每位读者每篇一票);`view_count` 已随 #601 删除 | `src/service/objects/knowledge_article.object.ts` |
| KB-006 | 知识库视图 | 已发布按有用票数、我的草稿(draft+in_review)、按分类分组全量(复审队列已随 #781 裁决删除) | `src/service/views/knowledge_article.view.ts` |
| KB-007 | 知识库权限面 | 服务坐席可建/改(无删,归档留给管理员),销售只读,匿名访客一律拒绝(门户走 `allowAnonymous` 视图而非放宽对象读) | `src/sales/profiles/service-agent.profile.ts`、`src/sales/profiles/guest-portal.profile.ts` |

## MKT — 营销活动

| 编号 | 功能 | 说明 | 实现锚点 |
| --- | --- | --- | --- |
| MKT-001 | 活动对象 | 市场活动(`crm_campaign`):CPG-{0000} 编号,类型/渠道,预算四件套与 `response_rate`/`roi` 公式,无父活动层级,全组织可读 | `src/marketing/objects/campaign.object.ts` |
| MKT-002 | 活动校验 | 结束日须晚于开始日、进入 in_progress 须起止日齐备、实际成本超预算告警 | `src/marketing/objects/campaign.hook.ts` + validations |
| MKT-003 | 活动成员联结对象 | `crm_campaign_member`:挂 Lead 或 Contact(二选一强制),4 状态响应生命周期(sent → responded / converted / unsubscribed —— 每个值都有真实写入方),受父活动控共享;人物删除级联(GDPR) | `src/marketing/objects/campaign_member.object.ts` + `campaign_member.hook.ts` |
| MKT-004 | 批量入组成员 | 屏幕流(以调用者身份运行):线索按状态、联系人按部门筛选(均要求有邮箱、未退订;线索另须未转化,上限 1000),逐人经 `campaign_lead_member_enroll`/`campaign_contact_member_enroll` 子流程去重插入成员,`added_date` 由字段默认值盖戳;无成员创建权者逐人被拒,结束消息给出两个计数;单条加入走 `create_campaign`(线索)/`add_contact_to_campaign`(联系人),同经这两个子流程,不看邮箱、没有邮箱的联系人照常加入(#3006 裁决 C) | `src/marketing/flows/campaign-enrollment.flow.ts` + `src/marketing/flows/campaign-member-enroll.flow.ts` + `src/marketing/actions/campaign.actions.ts`(`enroll_leads`) |
| MKT-005 | 活动指标实时重算 | 成员变更、商机归因变更、线索转化、活动状态流转四类事件各自触发一次全量重算(入组数/响应数/线索数/转化数/商机数/赢单数/实际营收);不再是「完成时快照」,进行中的活动即时出数 | `src/sales/objects/lead.campaign-metrics.hook.ts` + `src/sales/objects/opportunity.campaign-metrics.hook.ts` + `src/marketing/objects/campaign.hook.ts` + `src/marketing/objects/campaign_member.hook.ts` |
| MKT-006 | 活动自动完结 | 每日 02:00 把过了 `end_date` 的 in_progress 活动置 completed(状态流转随即触发一次指标重算) | `src/marketing/flows/campaign-completion.flow.ts` |
| MKT-007 | 活动时间可视化 | 全仓唯一同时具备 gantt/calendar/timeline 三种时间视图的对象 | `src/marketing/views/campaign.view.ts` |
| MKT-008 | 营销协作权限 | planning/in_progress 活动共享给营销经理/总监(可编辑);marketing_user 经 RLS 放宽可编辑他人活动与系统创建的成员行 | `src/marketing/sharing/campaign.sharing.ts` + `src/sales/profiles/marketing-user.profile.ts` |
| MKT-009 | 退订闭环 | 成员置 `unsubscribed` 时经 hook 回写该 lead/contact 的 `email_opt_out`,使入组流与发信动作既有的退订尊重形成闭环;`mark_responded` 动作只写 `status: responded`,`has_responded`/`response_date` 由 `campaign_member_lifecycle` 随状态盖戳(在记录上直接改状态同理) | `src/marketing/objects/campaign_member.hook.ts` + `src/marketing/actions/campaign.actions.ts`(`mark_responded`) |

## FCT — 预测与销售业绩

| 编号 | 功能 | 说明 | 实现锚点 |
| --- | --- | --- | --- |
| FCT-001 | 预测对象 | `crm_forecast`:按 owner×期间(月/季)的管道快照,四个累计金额桶 + quota,`attainment_pct`/`coverage_ratio`/`expected_amount` 公式,私有共享 | `src/sales/objects/forecast.object.ts` |
| FCT-002 | 期间族派生 | 写入时由 hook 自动派生 `period_start`/`period_end`/`period_label`(如 "Q3 2026"),以 `snapshot_date` 为锚,杜绝期间边界漂移;`snapshot_date` 由字段自身的 `defaultValue` 默认为当天 | `src/sales/objects/forecast.hook.ts` + `src/sales/objects/forecast.object.ts`(`snapshot_date`) |
| FCT-003 | 夜间预测快照 | 每日 03:00 为每个有活跃商机的 owner upsert 当季快照并累加四桶(pipeline/best_case/commit/closed);quota 保持手工维护 | `src/sales/flows/forecast-snapshot.flow.ts` |
| FCT-004 | 预测类别累计桶 | 桶边界即 `crm_opportunity.forecast_category` 存储列(由阶段派生),与商机视图和仪表板共用同一定义 | `src/sales/objects/forecast.object.ts` + `src/sales/objects/opportunity.hook.ts` |
| FCT-005 | 预测视图 | 本季度视图(period+period_start 双条件钉死单一快照)、我的预测、按期间分组的金额汇总列表 | `src/sales/views/forecast.view.ts` |
| FCT-006 | AI 营收预测技能 | 分析管道健康度、暴露风险交易,按加权值(金额×概率)给出带区间的营收预测并可视化 | `src/sales/skills/revenue-forecasting.skill.ts` |
| FCT-007 | 销售业绩仪表板 | 17 个 widget:管道/QTD 赢单/赢率三件套、按预测类别管道、按人配额达成与赢率、输单原因、阶段×来源透视表 | `src/sales/dashboards/sales.dashboard.ts` |
| FCT-008 | 高管与 CRM 总览仪表板 | 高管版(YTD 营收、行业分布、获客节奏,9 widget)与全员总览版(营收/管道/来源,9 widget) | `src/sales/dashboards/executive.dashboard.ts`、`src/sales/dashboards/crm.dashboard.ts` |
| FCT-009 | 预测数据集 | `forecast_metrics`(attainment 派生比率);度量跨期间不可加,消费方必须钉期间(构建期测试强制) | `src/sales/datasets/forecast.dataset.ts` |
| FCT-010 | 报表入口 | 出货的每份报表各一个导航条目,集中在默认折叠的 Reports 分组;条目按其报表所读对象的读取权限显示;服务模块的工单报表经 `navigationContributions` 填入同一分组 | `src/sales/apps/crm.app.ts`(`group_reports`)、`src/service/index.ts` |

## ACT — 任务与活动

| 编号 | 功能 | 说明 | 实现锚点 |
| --- | --- | --- | --- |
| ACT-001 | 任务对象 | 待办(`crm_task`):五路多态关联(账户/联系人/商机/线索/工单),优先级与 `priority_rank`,提醒时间校验,进度与工时 | `src/sales/objects/task.object.ts` |
| ACT-002 | 任务完成语义 | 进入 completed 自动补 `completed_date`、进度置 100;维护 `is_completed`/`is_overdue` 布尔 | `src/sales/objects/task.hook.ts`(`task_completion`) |
| ACT-003 | 重复任务生成器 | 完成时按 daily/weekly/monthly/yearly×间隔克隆下一期(月末日期 clamp 防漂移),超过 `recurrence_end_date` 终止 | `src/sales/objects/task.hook.ts`(`task_recurrence`) |
| ACT-004 | 任务到期提醒 | 每小时扫描 `reminder_date` 已到的未完成任务,通知 owner 并清空提醒时间去重 | `src/sales/flows/task-due-reminder.flow.ts` |
| ACT-005 | 紧急任务告警 | 新建 urgent 任务即刻通知 owner(warning 级) | `src/sales/flows/task-urgent-alert.flow.ts` |
| ACT-006 | 任务视图族 | 8 个 tab:未完成看板、到期日历、带进度条的 gantt(全仓唯一)、按人 worklog timeline、我的/高优/积压队列 | `src/sales/views/task.view.ts` |
| ACT-007 | 事件对象 | 日历时段互动记录(`crm_event`):类型/状态(planned/held/cancelled/no_show)、起止时间与时长自动派生、五路多态关联 | `src/sales/objects/event.object.ts` + `.hook.ts`(`event_schedule_derive`) |
| ACT-008 | 事件参与者联结对象 | `crm_event_attendee`:异构参与者(联系人/线索/内部用户/外部客人),响应状态与组织者标记,受父事件控共享;人物删除级联 | `src/sales/objects/event_attendee.object.ts` |
| ACT-009 | 活动记录动作家族 | 15 个动作(记录通话/记录会议/安排会议 × 线索/联系人/客户/商机/工单):建真实事件+参与者行+`sys_activity` 时间线条目 | `src/sales/actions/activity-actions.ts`(工厂 + 线索/联系人/客户/商机)+ `src/service/actions/case-activity.actions.ts`(工单) |
| ACT-010 | 互动 recency 冒泡 | held 事件与完成任务向上冒泡(含经联系人/商机/工单走到父客户):写客户 `last_activity_date` 与联系人/线索 `last_contacted_date` | `src/sales/objects/event.hook.ts` + `src/sales/objects/task.hook.ts`(activity bubble) |
| ACT-011 | 事件日历 | 全局日历 + 我的日历(全仓唯一双日历对象)、按人泳道的团队 timeline、即将进行/互动历史队列 | `src/sales/views/event.view.ts` |
| ACT-012 | 活动导航与仪表板 | 独立 Activity 导航组(事件 + Sales Activity 仪表板;日历与互动历史是事件列表的视图 tab,My Calendar 在 My Work 组);活动仪表板 13 widget 含 30/60/90 天静默客户计数 | `src/sales/apps/crm.app.ts`(`group_activity`)+ `src/sales/dashboards/activity.dashboard.ts` |
| ACT-013 | 活动数据集 | `event_metrics`(周分桶、面客分钟数)与 `task_metrics`(逾期/进度) | `src/sales/datasets/event.dataset.ts`、`src/sales/datasets/task.dataset.ts` |

## APR — 审批

| 编号 | 功能 | 说明 | 实现锚点 |
| --- | --- | --- | --- |
| APR-001 | 大额商机两级审批 | ≥$100K 触发销售经理审批,>$500K 追加销售总监签字(create/update 孪生流,ADR-0019 approval 节点) | `src/sales/flows/opportunity-approval.flow.ts` |
| APR-002 | 审批行为语义 | first_response(先响应者决定)、审批期间锁记录、`approval_status` 字段实时镜像审批状态 | `src/sales/flows/opportunity-approval.flow.ts` |
| APR-003 | 审批结果处置 | 通过写 `approved_date` 并通知 owner;拒绝置 rejected 并通知修改后重提(warning 级) | `src/sales/flows/opportunity-approval.flow.ts` |
| APR-004 | 空审批人兜底 | 审批岗位无人在职时 `onEmptyApprovers: 'admin_rescue'` 挂起等管理员接管,不搁死记录 | `src/sales/flows/opportunity-approval.flow.ts` |
| APR-005 | 审批收件箱 | `My Work` 导航组的 Inbox 入口(`component`/`approvals:inbox`,带 `sys_approval_request` 存在性守卫);#1259 起原 Approvals 单条目分组已取消 | `src/sales/apps/crm.app.ts`(`nav_approval_requests`) |

## PRM — 权限与共享

| 编号 | 功能 | 说明 | 实现锚点 |
| --- | --- | --- | --- |
| PRM-001 | 六个权限集矩阵 | system_admin/sales_rep/sales_manager/service_agent/marketing_user/guest_portal,显式允许制,覆盖全部业务对象;SaaS 组合以 tenant_admin 替换 system_admin。岗位在自身的 `permissionSets` 里声明所发放的权限集(`service_manager` 岗位发放 `service_agent`) | `src/sales/profiles/` + `src/sales/sharing/positions.ts` + `objectstack.composition.ts` |
| PRM-002 | Guest Portal | 匿名访客仅可创建 lead 与 case(服务两个公开表单),零读取、零编辑、无导出位 | `src/sales/profiles/guest-portal.profile.ts` |
| PRM-003 | 字段级安全 | 如 `annual_revenue`/`health_score` 对销售只读、`crm_case.internal_notes` 对销售完全遮蔽、坐席可读写 | `src/sales/profiles/*.profile.ts`(fieldPermissions) |
| PRM-004 | 导出权限闸门 | `allowExport` 是真实闸门(未设即拒):仅在有读权限且视图提供导出界面的五个对象上授予,服务端 `canExport` 把关 | `src/sales/profiles/index.ts` |
| PRM-005 | 所有权转移轴 | `allowTransfer` 控制把记录种到/改到他人名下:管理员全量、经理对其可写的销售记录、坐席仅在任务上窄授权(工单升级派单所需) | `src/sales/profiles/index.ts` |
| PRM-006 | 十二条条件共享规则 | 客户团队(customer→经理可编辑)、NA/EU 区域(按 `territory`)、活动领导层(经理/总监)、工单升级(critical→服务经理可编辑、服务总监只读)、无主工单分诊(→坐席可编辑)、升级前负责人(`escalated_from`,只读)、大单(≥$100K→总监/高管只读)、预测(→销售经理可编辑、不可删除) | `src/*/sharing/` |
| PRM-007 | 扁平岗位结构 | 12 个岗位(销售/服务/营销三线 + NA/EU 区域组),无层级、可见性不向上滚动,每个层级各带自己的授权 | `src/sales/sharing/positions.ts` |
| PRM-008 | 行级安全(RLS) | 私密商机仅 owner 可见(经理与营销两份 select 规则);营销对活动/成员的 update 放宽 | `src/sales/profiles/sales-manager.profile.ts`、`src/sales/profiles/marketing-user.profile.ts` |
| PRM-009 | OWD 共享模型分布 | 销售/服务核心对象 private;产品/活动/知识库 public_read;联系人与四个明细/联结对象 controlled_by_parent | `src/*/objects/*.object.ts`(sharingModel) |
| PRM-010 | 演示人员编制 | `pnpm demo:staff` 脚本(刻意非元数据、不进发布产物):按 `src/sales/sharing/demo-staffing.ts` 的编制表造可登录演示账号,补齐岗位授权链 | `src/sales/sharing/demo-staffing.ts` |

## ADM — 管理与设置

| 编号 | 功能 | 说明 | 实现锚点 |
| --- | --- | --- | --- |
| ADM-001 | 应用定义与导航 | `crm_enterprise` 应用:7 个导航组(Service/Sales/My Work/Activity/Marketing/Insights/Reports),橙色品牌;落地页按岗位:销售经理/管理员/营销用户落在 Home(高管仪表板),销售代表经应用的 `landing` 落在 My Work › My Deals(#2740),服务岗位落在 Service Overview | `src/sales/apps/crm.app.ts` |
| ADM-002 | 销售代表首页 | 已移除 (#2740):销售代表的自写首页随维护者的自定义页清理删除;销售代表改为经应用的 `landing` 落在 My Work › My Deals(见 ADM-001),其余岗位落地不变 | `src/sales/apps/crm.app.ts` |
| ADM-003 | 启动器与工具条 | **已移除 (#2118)**:曾有 App Launcher 与 Utility Bar 两个页面,但只能经手输 URL 打开,没有任何导航入口;前者重复控制台自带的应用切换,后者并不悬浮,只在主栏内平铺(控制台没有工具条槽位,上游 objectstack#23610)。两页连同其四语言文案一并下线,应用内不再有对应功能 | 已删除 |
| ADM-004 | 数据导入 | 3 个可复用导入映射(客户/联系人/线索,CSV/XLSX upsert)+ 行业与线索来源同义词表 + 现成模板 | `src/sales/mappings/` + `assets/import-templates/` |
| ADM-005 | 数据导出 | 五对象(客户/联系人/线索/商机/工单)列表 CSV/XLSX 导出,经单一服务端路由与 `allowExport` 权限把关 | `src/*/views/*.view.ts`(exportOptions)+ `src/sales/profiles/index.ts` |
| ADM-006 | 文件与附件 | 6 个对象启用附件面(客户/联系人/商机/报价/合同/工单);记录评论 feed 全对象默认开启;产品图/logo/头像/签名等媒体字段带服务端类型与大小限制 | `src/*/objects/*.object.ts`(enable.files)+ `src/sales/objects/index.ts`(机制说明) |
| ADM-007 | 通知体系 | 全部流程经声明式 notify 节点(ADR-0012)发 inbox+email,收件人统一为记录 owner(转化/生成报价通知操作者);severity 分级 | `src/*/flows/*.flow.ts` |
| ADM-008 | 多语言 | en/zh-CN/ja-JP/es-ES 四语言全量翻译:对象/字段/选项/视图/表单分区/动作/仪表板/页面/导航/通用文案 | `src/sales/translations/` |
| ADM-009 | 分析语义层 | 9 个 dataset(ADR-0021)承载全部仪表板与报表的维度/度量定义,含派生比率与跨对象维度 | `src/*/datasets/` |
| ADM-010 | 种子数据 | 20 个种子数据集(客户 9/线索 21/商机 23/工单 38/事件 29/活动成员 51 等):除预测(`upsert`,每次启动按日历重新对位)外均只插入一次(`mode: 'ignore'`,#2139),重启保留用户的编辑;金额自明细派生、区域与流失时钟按演示可观测性设计 | `src/*/data/` + `objectstack.composition.ts`(`CrmSeedData`) |
| ADM-011 | 演示数据认领 | **已移除 (#1892)**:曾以 `demo_bootstrap` 计划流程每 10 分钟扫描,把 12 个对象的无主种子记录认领给首个真实用户。平台(17.6.0 起)在种子写入完成时自行把无主种子记录交给首位管理员,该流程随之退役,应用内不再有对应功能 | 已删除 |
| ADM-012 | AI Live Data 技能 | 每次先读取当前活 schema 再查询——管理员新加字段后 AI 立即可用(平台 `ask` 助手挂载,skills-only 架构) | `src/sales/skills/live-data.skill.ts` |
| ADM-013 | 应用内规则手册 | 4 篇随包文档:总览/销售规则(路由、审批阈值、停滞窗口)/服务规则(SLA、升级)/管理手册(岗位、共享、12 个自动化旋钮) | `src/docs/` |
| ADM-014 | 字段历史跟踪 | 各对象关键字段 `trackHistory`(owner、状态/阶段/优先级、金额/营收等)驱动记录页 History 审计流 | `src/*/objects/*.object.ts` |
| ADM-015 | 平台能力声明 | `requires: automation/triggers/analytics/auth/ui/approvals/sharing`;`ai` 刻意不列(开源版无 AI service,技能仍编入产物在云端运行);每个包各自声明 | `src/sales/index.ts`、`src/service/index.ts` |
| ADM-016 | 对象颜色 | 每个对象在平台调色板中声明一种颜色(`color`),图标画在该色圆角方块上:模块应用的对象取其应用色系(服务蓝、营销粉、订单到收款绿、项目交付青、费用紫);销售应用侧栏相邻对象颜色不同,线索/客户/联系人/商机四色各异(#2748、#2733) | `src/*/objects/*.object.ts` + `test/object-colours.test.ts` |

## EXP — 费用报销

增量追加(hotcrm#2556、hotcrm#2559、hotcrm#2578、hotcrm#2579、hotcrm#2581),不在 2026-08-07 的全量清点里,所以不进上方总览统计。

| 编号 | 功能 | 说明 | 实现锚点 |
| --- | --- | --- | --- |
| EXP-001 | 费用报销模块与应用 | 独立的 `app.objectstack.hotcrm.expense` 模块和「费用报销」应用,租户可停用;每个内部岗位都能记录、查看和编辑自己的费用,财务看全部 | `src/expense/index.ts` |
| EXP-002 | 费用记录 | 描述、日期、类别、金额、付款方(员工/公司)、商户、票据号、来源(手工/智能体/导入)、可计费,票据走附件;不带币种 | `src/expense/objects/expense.object.ts` |
| EXP-003 | 报销单 | 费用放进报销单一起提交(REQ-0011,hotcrm#2559):编号、标题、提交人、客户、合计、应报销(只算员工垫付)、状态 草稿/已提交/已批准/已付款/已驳回、审批人、提交/批准时间、备注、检查提示、付款日期与参考号;费用的状态跟随报销单,任何人不能手动写批准/驳回;只有草稿报销单可删除 | `src/expense/objects/expense_report.object.ts`、`src/expense/objects/expense_report.hook.ts`、`src/expense/objects/expense.hook.ts` |
| EXP-004 | 提交报销 | 在我的费用里勾选一笔或多笔(或在单笔记录页)点「提交报销」,同一次点击生成并提交报销单;每个项目一张报销单,无项目的另一张;所选费用有任何问题则整批拒绝、什么都不写;项目已锁定、已关闭或已取消的那张报销单留在草稿(费用仍在其上),其余照常提交,点击以错误结束并点名未提交的报销单(#2764) | `src/expense/actions/expense.actions.ts` |
| EXP-005 | 无项目报销单审批 | 由报销人的上级审批(无上级时由财务控制),合计 ≥2,000 再交财务控制;撤回、驳回后退回草稿再提交 | `src/expense/flows/expense-report-approval.flow.ts` |
| EXP-006 | 项目报销单审批 | 写明项目的报销单由项目经理审批,合计 ≥2,000 再交财务;项目已关闭、已取消或已锁定时报销单不能提交:校验规则当场拒绝并说明原因,报销单仍是草稿(hotcrm#2764;流程里的退回草稿与通知留作兜底);项目字段与本审批流程都属于项目交付模块(2026-11-19 由 hotcrm#2575 从费用包搬回,objectstack#34616 已在 18.6.0 修复) | `src/psa/flows/expense-report-project-approval.flow.ts`、`src/psa/extensions/expense-project.extension.ts` |
| EXP-007 | 标记已付款 | 财务控制、应收会计在「待付款的报销单」里对已批准的报销单记录付款日期和参考号;只记录,不付款、不记账 | `src/expense/actions/expense.actions.ts` |
| EXP-008 | 报销单视图 | 我的报销单、待我审批的报销单、待付款的报销单、全部报销单 | `src/expense/views/expense_report.view.ts` |
| EXP-009 | 出差申请 | `crm_expense_request`(界面叫「出差申请」):事由、出差人、目的地、起止日期、天数(自动算)、客户(可空)、一个预计总额、行程、备注、来源、检查提示,附件;六个状态 草稿/已提交/已批准/已驳回/已取消/已关闭;批准后事由、目的地、日期、金额(及项目)锁定;出差人一键提交、取消出差、关闭;在「费用报销」应用,「我的出差申请」也贡献进「项目交付」应用 | `src/expense/objects/expense_request.object.ts`、`src/expense/actions/expense-request.actions.ts` |
| EXP-010 | 出差申请审批 | 没有项目的申请提交后由出差人的上级审批(无上级时由财务控制),只有一级、财务不参与;审批人经共享规则可见;任何人不能手动写批准/驳回 | `src/expense/flows/expense-request-approval.flow.ts`、`src/expense/objects/expense_request.hook.ts` |
| EXP-011 | 项目出差申请审批 | 项目交付模块给出差申请扩展可选的「项目」(选择框不提供已关闭/已取消的项目);有项目的申请由项目经理审批,只有一级,与无项目路径互斥;项目无项目经理或项目经理本人出差时交管理员;项目页面「相关」列出出差申请,不计入项目成本(审批流程属于项目交付模块,2026-11-19 由 hotcrm#2575 从费用包搬回) | `src/psa/flows/expense-request-project-approval.flow.ts`、`src/psa/extensions/expense-project.extension.ts` |
| EXP-012 | 出差申请行程明细 | `crm_expense_request_line`(界面叫「行程明细」):出差申请下的一程,类型(航班/火车/用车/酒店/其他)、出发地、到达地、起止日期、要求、预订号;不带金额,可选;在申请页面上按出行顺序列出;从提交起各程计划值锁定、不能增删,预订号始终可写 | `src/expense/objects/expense_request_line.object.ts`、`src/expense/objects/expense_request_line.hook.ts` |
| EXP-013 | 报销单引用出差申请 | 「按出差申请报销」与「提交报销」同一段脚本,多一个必选的出差申请参数(只列本人已批准的申请),生成的报销单写明申请;「提交报销」仍然一键、不弹框(18.5.0 上任何参数都会弹框);申请上显示已报销金额(已提交/已批准/已付款报销单合计)、与预计的差额、是否超出预计和报销单列表;报销单给审批人看出差预计、已报销和是否超出(存值,审批人不一定能打开申请);超出不拦;最后一张未完结报销单付款后申请自动关闭;已取消/已关闭的申请不能再报销 | `src/expense/actions/expense.actions.ts`、`src/expense/objects/expense_report.object.ts`、`src/expense/objects/expense_report.hook.ts`、`src/expense/objects/expense_request.object.ts` |
| EXP-014 | 费用标准与检查提示 | `crm_expense_standard`(界面叫「费用标准」):名称、类别(可空=任何类别)、限额(可空,只有文字的规定)、计算单位(每晚/每天/每笔/每次出差,有限额时必填)、适用范围(文字)、说明、启用;财务控制、应收会计和管理员维护,所有记录费用的人可读;只在「费用报销」应用;系统里没有任何校验、钩子、流程或公式读取标准,超标照常保存提交。费用新增「检查提示」(助手或本人写检查发现,审批人在报销单的费用列表里看到,随费用一起锁定);票据号加索引便于查重 | `src/expense/objects/expense_standard.object.ts`、`src/expense/objects/expense.object.ts`、`src/sales/profiles/_expense-grants.ts` |
| EXP-015 | 费用助手技能 | 两项技能:「费用代填」(`expense_filing`,给花钱的人:按票据填费用、来源=助手、查重、通过上传链接附票据、对照费用标准把发现写进每条费用的检查提示、起草出差申请、得到同意才提交)和「费用检查」(`expense_check`,给审批人和财务:列出超标、重复、缺票据、超出出差预计,只读,告诉读者,不审批不驳回不标记已付);对助手开放七个动作(提交报销、按出差申请报销、报销单提交与退回草稿、出差申请提交/取消出差/关闭),发给审批人或不可撤销的需先确认;「标记已付款」不开放;审批中的报销单整张锁定,检查提示写在提交前的每条费用上 | `src/expense/skills/`、`src/expense/actions/expense.actions.ts`、`src/expense/actions/expense-request.actions.ts` |

---

## PSA — 项目交付(开票)

增量追加(项目交付第三阶段,hotcrm#2621、hotcrm#2622),不在 2026-08-07 的全量清点里,所以不进上方总览统计。项目交付的其余能力见 `docs/architecture/psa-module-plan.md`。

| 编号 | 功能 | 说明 | 实现锚点 |
| --- | --- | --- | --- |
| PSA-001 | 准备开票 | 项目经理、项目总监、PMO 和管理员在项目上选开票截止日期,把已批准工时单上的可计费工时和已批准的可计费费用(截止日及之前、尚未出账)放到项目订单(无订单时合同)下的一条新回款计划上,并在每条工时和费用的「开票于」写上它;一个事务,失败不留任何内容;不计费、无订单无合同、无可开票内容、订单与回款停用时拒绝(hotcrm#2621) | `src/psa/actions/billing.actions.ts`、`src/psa/extensions/billing.extension.ts` |
| PSA-002 | 已出账与未出账 | 项目「财务」区显示已出账(已出账工时金额 + 已出账费用,从写了「开票于」的工时和费用一跳汇总)与未出账(已批准待开票减已出账,存值以便列表筛选),两者相加等于已批准待开票;项目成员看不到这三个数字及其组成,同时持有财务控制、系统管理员或项目经理权限集的人仍看得到(与成本字段同一两角色规则);项目概览仪表盘的「各项目出账情况」表列出还有未出账的项目,作为开票清单(按未出账筛选的列表视图因该字段对项目成员隐藏而不可行);项目财务数据集与项目概览仪表盘增加这三个数字;已开发票与已回款不在项目上汇总,在每条回款计划上看(hotcrm#2622) | `src/psa/objects/project.object.ts`、`src/psa/datasets/project.dataset.ts`、`src/psa/dashboards/projects-overview.dashboard.ts`、`src/sales/profiles/project-member.profile.ts`、`src/sales/profiles/_psa-grants.ts` |

---

## 附:清点范围核对单

按 #1052 的完整性要求逐项核对,均已覆盖:

- 17 个业务对象与全部 hook:LEA/ACC/OPP/QUO/CON/SVC/KB/MKT/FCT/ACT 各域首行起
- 客户工作台(已移除):ACC-007;报价与合同完整生命周期:QUO-002~008、CON-002~006
- 产品:QUO-010~013;任务/事件与参与者:ACT-001~008;互动历史:ACT-009~011、ACC-005
- 知识库审核流:KB-002~004;数据导入导出:ADM-004/005;批量操作:LEA-013、OPP-011、ACC-006
- 文件上传:ADM-006;审批流:APR 全域;guest portal:PRM-002、LEA-006、SVC-005
- 通知:ADM-007 及各流程行;多语言:ADM-008
