//! MCP-shaped tools exposed to the built-in DBX AI agent and (via
//! `external_tools: true`) to the external `dbx` MCP server.
//!
//! Tools never touch database credentials: the AI reads table values with DBX's
//! own database tools and passes `{ columns, rows }` to `chart_upsert`.

use crate::store::{self, Store, CHART_KINDS};
use serde_json::{json, Value};
use std::time::{SystemTime, UNIX_EPOCH};

fn now_hex() -> String {
    let nanos = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0);
    format!("{:x}", nanos)
}

pub fn tools() -> Value {
    json!({
        "tools": [
            {
                "name": "chart_get_guide",
                "description": "获取图表工作区的规范：支持的图表类型（kind）、图表文档字段、数据集 data 的格式（columns + rows）、创建/更新图表的调用方式。生成图表前先调用一次。本工具只读。",
                "inputSchema": { "type": "object", "properties": {} },
                "annotations": { "readOnlyHint": true }
            },
            {
                "name": "chart_list_projects",
                "description": "列出图表工作区里的项目，以及每个项目的目录（folders）与图表文件（charts）。只读。",
                "inputSchema": { "type": "object", "properties": {} },
                "annotations": { "readOnlyHint": true }
            },
            {
                "name": "chart_read",
                "description": "读取一个图表文件：类型、标题、轴配置、配色、数据集（含 X/Y 值与列名）。只读。",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "projectId": { "type": "string", "description": "项目 id" },
                        "chartId": { "type": "string", "description": "图表 id" }
                    },
                    "required": ["projectId", "chartId"]
                },
                "annotations": { "readOnlyHint": true }
            },
            {
                "name": "chart_create_project",
                "description": "新建一个图表项目。项目名不能与已有项目重名。写入操作，需要用户确认。",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "name": { "type": "string", "description": "项目名称" }
                    },
                    "required": ["name"]
                }
            },
            {
                "name": "chart_upsert",
                "description": "新建或更新一个图表文件：把 AI 取到的数据（columns + rows）写入图表并落盘。新建时必须给 name 与 kind；更新时给 chartId。可选 projectId（省略时按 projectName 查找或创建项目，默认名「AI 图表」）、parentId（目录 id，省略为项目根）。提供 data 或 datasets 时替换全部数据集。写入操作，需要用户确认。",
                "inputSchema": {
                    "type": "object",
                    "properties": {
                        "projectId": { "type": "string" },
                        "projectName": { "type": "string" },
                        "parentId": { "type": "string" },
                        "chartId": { "type": "string" },
                        "name": { "type": "string", "description": "图表名称（新建必填）" },
                        "kind": { "type": "string", "enum": ["line", "scatter", "bar", "hbar", "area", "pie"] },
                        "title": { "type": "string" },
                        "xName": { "type": "string" },
                        "yName": { "type": "string" },
                        "xField": { "type": "string", "description": "X 字段名；默认 data.columns[0]" },
                        "yField": { "type": "string", "description": "Y 字段名；默认 data 中第一个数值列" },
                        "legend": { "type": "boolean" },
                        "yLog": { "type": "boolean" },
                        "dual": { "type": "boolean" },
                        "grid": { "type": "boolean" },
                        "palette": { "type": "integer" },
                        "data": {
                            "type": "object",
                            "description": "单数据集：{ columns: [列名...], rows: [[值...], ...] }",
                            "properties": {
                                "columns": { "type": "array", "items": { "type": "string" } },
                                "rows": { "type": "array", "items": { "type": "array" } }
                            },
                            "required": ["columns", "rows"]
                        },
                        "datasets": {
                            "type": "array",
                            "description": "多数据集：每项 { name?, xField?, yField?, data: { columns, rows } }",
                            "items": {
                                "type": "object",
                                "properties": {
                                    "name": { "type": "string" },
                                    "xField": { "type": "string" },
                                    "yField": { "type": "string" },
                                    "data": { "type": "object" }
                                },
                                "required": ["data"]
                            }
                        }
                    }
                }
            }
        ]
    })
}

fn guide() -> Value {
    json!({
        "chartTypes": [
            { "kind": "line", "name": "折线图", "use": "趋势 / 时间序列，按类别或数值 X 轴排列多个系列" },
            { "kind": "scatter", "name": "散点图", "use": "两个数值列的相关性：X、Y 都作为数值坐标" },
            { "kind": "bar", "name": "柱状图", "use": "类别对比，按 X 轴类别画柱" },
            { "kind": "hbar", "name": "条形图", "use": "水平条形图，适合类别排名" },
            { "kind": "area", "name": "面积图", "use": "与折线相同但带面积填充" },
            { "kind": "pie", "name": "饼图 / 环图", "use": "用第一列类别做名称、Y 列做数值，只使用第一个数据集" }
        ],
        "dataFormat": {
            "single": { "columns": ["month", "registrations"], "rows": [["2026-01", 120], ["2026-02", 135]] },
            "datasets": [
                { "name": "系列名", "data": { "columns": ["month", "value"], "rows": [["2026-01", 42]] } }
            ],
            "rules": [
                "每个数据集最多 64 列、5000 行；多数据集时可各自指定 xField / yField",
                "Y 列必须是数值或可转数值的字符串；非数值会变成空点",
                "散点图的 X 列也必须是数值；类别型 X 请改用折线图 / 柱状图",
                "需要从数据库取数时，请先用 DBX 自带的数据库工具执行只读 SQL，再把结果转成 columns + rows 传入 chart_upsert",
                "data / datasets 会整体替换图表里原有的数据集"
            ]
        },
        "chartDocument": {
            "schemaVersion": 1,
            "kind": "line | scatter | bar | hbar | area | pie",
            "title": "图表标题",
            "xName": "X 轴名称",
            "yName": "Y 轴名称",
            "legend": true,
            "yLog": false,
            "dual": false,
            "grid": true,
            "palette": 0,
            "datasets": ["同 dataFormat 转换后的结构（由 chart_upsert 生成，无需手写）"]
        },
        "howTo": "调用 chart_upsert：新建时传 { name, kind, projectName 或 projectId, parentId?, data | datasets, title?, xName?, yName? }；更新时传 { chartId, projectId?, data | datasets, ...可选字段 }。返回 projectId、chartId、name 与保存路径。",
        "afterWrite": "写入成功后，已打开的图表工作台会收到刷新事件并显示新图表；用户也可以在项目树中双击/打开该图表。",
        "externalClients": "同一组工具在外部 MCP 客户端（如 Claude Code、Cursor）中暴露为 dbx_charts__chart_upsert 等名字；数据仍由外部 AI 自行取数后作为 columns+rows 传入。"
    })
}

fn opt_str(value: &Value, key: &str) -> Option<String> {
    value.get(key).and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).map(|s| s.to_string())
}

fn req_str(value: &Value, key: &str) -> Result<String, String> {
    opt_str(value, key).ok_or_else(|| format!("缺少参数: {key}"))
}

fn as_number(value: Option<&Value>) -> Value {
    match value {
        Some(Value::Number(n)) => json!(n.as_f64().unwrap_or(0.0)),
        Some(Value::String(s)) => s.trim().parse::<f64>().ok().map(|n| json!(n)).unwrap_or(Value::Null),
        Some(Value::Bool(b)) => json!(if *b { 1.0 } else { 0.0 }),
        _ => Value::Null,
    }
}

fn is_numeric(value: &Value) -> bool {
    match value {
        Value::Number(_) => true,
        Value::String(s) => s.trim().parse::<f64>().is_ok(),
        _ => false,
    }
}

fn dataset_from_data(data: &Value, ds_name: Option<&str>, x_hint: Option<&str>, y_hint: Option<&str>, index: usize) -> Result<Value, String> {
    let columns: Vec<String> = data
        .get("columns")
        .and_then(Value::as_array)
        .ok_or_else(|| "data.columns 必须是字符串数组".to_string())?
        .iter()
        .map(|v| v.as_str().unwrap_or("").trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    if columns.is_empty() {
        return Err("data.columns 不能为空".to_string());
    }
    if columns.len() > 64 {
        return Err("data.columns 列数过多（上限 64）".to_string());
    }
    let rows_raw = data
        .get("rows")
        .and_then(Value::as_array)
        .ok_or_else(|| "data.rows 必须是二维数组".to_string())?;
    if rows_raw.len() > 5000 {
        return Err("data.rows 行数过多（每个数据集上限 5000 行）".to_string());
    }
    let rows: Vec<Vec<Value>> = rows_raw.iter().map(|r| r.as_array().cloned().unwrap_or_default()).collect();

    let xi = match x_hint {
        Some(f) => columns.iter().position(|c| c == f).ok_or_else(|| format!("X 字段「{f}」不在 columns 中"))?,
        None => 0,
    };
    let yi = match y_hint {
        Some(f) => columns.iter().position(|c| c == f).ok_or_else(|| format!("Y 字段「{f}」不在 columns 中"))?,
        None => {
            let mut found = None;
            for (ci, _) in columns.iter().enumerate() {
                if ci == xi {
                    continue;
                }
                if rows.iter().any(|r| r.get(ci).map(is_numeric).unwrap_or(false)) {
                    found = Some(ci);
                    break;
                }
            }
            found
                .or_else(|| if columns.len() > 1 { Some(if xi == 0 { 1 } else { 0 }) } else { None })
                .ok_or_else(|| "无法确定数值 Y 列：请提供 yField，或让 data 至少包含两列".to_string())?
        }
    };

    let x_values: Vec<Value> = rows.iter().map(|r| r.get(xi).cloned().unwrap_or(Value::Null)).collect();
    let values: Vec<Value> = rows.iter().map(|r| as_number(r.get(yi))).collect();
    let name = ds_name.map(|s| s.to_string()).unwrap_or_else(|| format!("AI 数据集 {}", index + 1));
    Ok(json!({
        "id": format!("ai-{}-{}", index, now_hex()),
        "name": name,
        "connectionId": null,
        "conn": "AI 提供的数据",
        "connKey": "other",
        "database": null,
        "schema": null,
        "mode": "sql",
        "table": "",
        "sql": "",
        "columns": columns,
        "xField": columns[xi],
        "yField": columns[yi],
        "rows": rows.len(),
        "fetchedAt": "",
        "xValues": x_values,
        "values": values
    }))
}

fn datasets_from_args(args: &Value) -> Result<Option<Vec<Value>>, String> {
    if let Some(list) = args.get("datasets").and_then(Value::as_array) {
        if list.is_empty() {
            return Ok(Some(Vec::new()));
        }
        if list.len() > 8 {
            return Err("datasets 数量过多（上限 8 个数据集）".to_string());
        }
        let mut out = Vec::new();
        for (i, item) in list.iter().enumerate() {
            let data = item.get("data").ok_or_else(|| format!("datasets[{i}] 缺少 data"))?;
            let name = opt_str(item, "name");
            let x_hint = opt_str(item, "xField");
            let y_hint = opt_str(item, "yField");
            out.push(dataset_from_data(data, name.as_deref(), x_hint.as_deref(), y_hint.as_deref(), i)?);
        }
        return Ok(Some(out));
    }
    if let Some(data) = args.get("data") {
        let x_hint = opt_str(args, "xField");
        let y_hint = opt_str(args, "yField");
        let name = opt_str(args, "name").or_else(|| Some("AI 数据集".to_string()));
        return Ok(Some(vec![dataset_from_data(data, name.as_deref(), x_hint.as_deref(), y_hint.as_deref(), 0)?]));
    }
    Ok(None)
}

fn apply_common_fields(doc: &mut Value, args: &Value, for_create: bool) -> Result<(), String> {
    let obj = doc.as_object_mut().ok_or_else(|| "图表文档必须是对象".to_string())?;
    if let Some(kind) = opt_str(args, "kind") {
        if !CHART_KINDS.contains(&kind.as_str()) {
            return Err(format!("不支持的图表类型: {kind}（可选: {}）", CHART_KINDS.join(", ")));
        }
        obj.insert("kind".into(), json!(kind));
    } else if for_create {
        obj.insert("kind".into(), json!(store::DEFAULT_KIND));
    }
    for key in ["title", "xName", "yName"] {
        if let Some(v) = args.get(key).and_then(Value::as_str) {
            obj.insert(key.into(), json!(v));
        }
    }
    for key in ["legend", "yLog", "dual", "grid"] {
        if let Some(v) = args.get(key).and_then(Value::as_bool) {
            obj.insert(key.into(), json!(v));
        }
    }
    if let Some(v) = args.get("palette").and_then(Value::as_i64) {
        obj.insert("palette".into(), json!(v.clamp(0, 3)));
    }
    Ok(())
}

fn list_projects(store: &Store) -> Result<String, String> {
    let listed = store.list_projects()?;
    let mut out = Vec::new();
    if let Some(items) = listed.get("projects").and_then(Value::as_array) {
        for item in items {
            let id = item.get("id").and_then(Value::as_str).unwrap_or_default();
            if let Ok(project) = store.get_project(id) {
                out.push(json!({
                    "id": project["id"], "name": project["name"], "updatedAt": project["updatedAt"],
                    "folders": project["folders"], "charts": project["charts"]
                }));
            }
        }
    }
    Ok(serde_json::to_string_pretty(&json!({ "projects": out })).map_err(|e| e.to_string())?)
}

fn read_chart(store: &Store, args: &Value) -> Result<String, String> {
    let project_id = req_str(args, "projectId")?;
    let chart_id = req_str(args, "chartId")?;
    let doc = store.read_chart(&project_id, &chart_id)?;
    Ok(serde_json::to_string_pretty(&doc).map_err(|e| e.to_string())?)
}

fn create_project(store: &Store, args: &Value) -> Result<String, String> {
    let name = req_str(args, "name")?;
    let project = store.create_project(&name)?;
    Ok(serde_json::to_string_pretty(&json!({
        "ok": true, "projectId": project["id"], "name": project["name"],
        "message": format!("已创建项目「{}」", project["name"].as_str().unwrap_or(""))
    }))
    .map_err(|e| e.to_string())?)
}

fn upsert_chart(store: &Store, args: &Value) -> Result<String, String> {
    // Resolve the project.
    let project_id = if let Some(pid) = opt_str(args, "projectId") {
        let _ = store.get_project(&pid)?;
        pid
    } else {
        let wanted = opt_str(args, "projectName").unwrap_or_else(|| "AI 图表".to_string());
        let listed = store.list_projects()?;
        let existing = listed
            .get("projects")
            .and_then(Value::as_array)
            .and_then(|list| list.iter().find(|p| p.get("name").and_then(Value::as_str) == Some(wanted.as_str())))
            .and_then(|p| p.get("id").and_then(Value::as_str))
            .map(str::to_string);
        match existing {
            Some(id) => id,
            None => match store.create_project(&wanted) {
                Ok(p) => p["id"].as_str().unwrap_or_default().to_string(),
                Err(e) if e.contains("同名项目") => {
                    let again = store.list_projects()?;
                    again
                        .get("projects")
                        .and_then(Value::as_array)
                        .and_then(|list| list.iter().find(|p| p.get("name").and_then(Value::as_str) == Some(wanted.as_str())))
                        .and_then(|p| p.get("id").and_then(Value::as_str))
                        .map(str::to_string)
                        .ok_or(e)?
                }
                Err(e) => return Err(e),
            },
        }
    };

    let datasets = datasets_from_args(args)?;

    if let Some(chart_id) = opt_str(args, "chartId") {
        // Update an existing chart.
        let mut doc = store.read_chart(&project_id, &chart_id)?;
        apply_common_fields(&mut doc, args, false)?;
        if let Some(list) = datasets {
            doc["datasets"] = json!(list);
        }
        if let Some(new_name) = opt_str(args, "name") {
            let node = store.rename_chart(&project_id, &chart_id, &new_name)?;
            if let Some(obj) = doc.as_object_mut() {
                obj.insert("name".into(), node["name"].clone());
            }
        }
        let saved = store.save_chart(&project_id, doc)?;
        return Ok(serde_json::to_string_pretty(&json!({
            "ok": true, "action": "updated", "projectId": project_id, "chartId": chart_id,
            "name": saved["name"], "kind": saved["kind"],
            "message": format!("已更新图表「{}」", saved["name"].as_str().unwrap_or(""))
        }))
        .map_err(|e| e.to_string())?);
    }

    // Create a new chart.
    let name = req_str(args, "name")?;
    let kind = opt_str(args, "kind").unwrap_or_else(|| store::DEFAULT_KIND.to_string());
    if !CHART_KINDS.contains(&kind.as_str()) {
        return Err(format!("不支持的图表类型: {kind}（可选: {}）", CHART_KINDS.join(", ")));
    }
    let mut doc = store::default_chart_doc("pending", &name, &kind);
    apply_common_fields(&mut doc, args, true)?;
    doc["datasets"] = json!(datasets.unwrap_or_default());
    let parent_id = opt_str(args, "parentId");
    let created = store.create_chart(&project_id, parent_id.as_deref(), &name, Some(&kind), Some(doc))?;
    let chart_id = created["id"].as_str().unwrap_or_default().to_string();
    let final_doc = store.read_chart(&project_id, &chart_id)?;
    let path = match parent_id {
        Some(pid) => {
            let project = store.get_project(&project_id)?;
            let folder_name = project
                .get("folders")
                .and_then(Value::as_array)
                .and_then(|fs| fs.iter().find(|f| f.get("id").and_then(Value::as_str) == Some(pid.as_str())))
                .and_then(|f| f.get("name").and_then(Value::as_str))
                .unwrap_or("目录");
            format!("{} / {}", project["name"].as_str().unwrap_or(""), folder_name)
        }
        None => project_name_of(store, &project_id),
    };
    Ok(serde_json::to_string_pretty(&json!({
        "ok": true, "action": "created", "projectId": project_id, "chartId": chart_id,
        "name": final_doc["name"], "kind": final_doc["kind"], "path": path,
        "message": format!("已创建图表「{}」（{}）", final_doc["name"].as_str().unwrap_or(""), path)
    }))
    .map_err(|e| e.to_string())?)
}

fn project_name_of(store: &Store, project_id: &str) -> String {
    store
        .get_project(project_id)
        .ok()
        .and_then(|p| p.get("name").and_then(Value::as_str).map(str::to_string))
        .unwrap_or_default()
}

pub fn call(store: &Store, tool: &str, args: &Value) -> Result<Value, String> {
    let outcome: Result<String, String> = match tool {
        "chart_get_guide" => Ok(serde_json::to_string_pretty(&guide()).map_err(|e| e.to_string())?),
        "chart_list_projects" => list_projects(store),
        "chart_read" => read_chart(store, args),
        "chart_create_project" => create_project(store, args),
        "chart_upsert" => upsert_chart(store, args),
        _ => Err(format!("未知工具: {tool}")),
    };
    Ok(match outcome {
        Ok(text) => json!({ "content": [ { "type": "text", "text": text } ], "isError": false }),
        Err(err) => json!({ "content": [ { "type": "text", "text": err } ], "isError": true }),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::PathBuf;

    fn temp_store() -> (Store, PathBuf) {
        let dir = std::env::temp_dir().join(format!("dbx-charts-mcp-test-{}", now_hex()));
        fs::create_dir_all(&dir).unwrap();
        (Store::new(dir.clone()), dir)
    }

    fn tool_text(result: &Value) -> String {
        result["content"][0]["text"].as_str().unwrap_or("").to_string()
    }

    #[test]
    fn upsert_creates_project_and_chart_with_dataset() {
        let (store, dir) = temp_store();
        let args = json!({
            "projectName": "AI 图表",
            "name": "注册趋势",
            "kind": "line",
            "data": { "columns": ["month", "registrations"], "rows": [["2026-01", 120], ["2026-02", "135"], ["2026-03", "n/a"]] },
            "xName": "月份", "yName": "注册数"
        });
        let result = call(&store, "chart_upsert", &args).unwrap();
        assert_eq!(result["isError"], false, "unexpected error: {}", tool_text(&result));
        let text = tool_text(&result);
        let meta: Value = serde_json::from_str(&text).unwrap();
        let project_id = meta["projectId"].as_str().unwrap().to_string();
        let chart_id = meta["chartId"].as_str().unwrap().to_string();
        let doc = store.read_chart(&project_id, &chart_id).unwrap();
        assert_eq!(doc["kind"], "line");
        assert_eq!(doc["xName"], "月份");
        assert_eq!(doc["yName"], "注册数");
        let ds = &doc["datasets"][0];
        assert_eq!(ds["xField"], "month");
        assert_eq!(ds["yField"], "registrations");
        assert_eq!(ds["rows"], 3);
        assert_eq!(ds["values"], json!([120.0, 135.0, null]));
        assert_eq!(ds["xValues"], json!(["2026-01", "2026-02", "2026-03"]));
        // update the same chart with a new bar dataset
        let update = json!({
            "projectId": project_id, "chartId": chart_id, "kind": "bar",
            "data": { "columns": ["q", "n"], "rows": [["Q1", 3], ["Q2", 5]] }
        });
        let result2 = call(&store, "chart_upsert", &update).unwrap();
        assert_eq!(result2["isError"], false, "{}", tool_text(&result2));
        let doc2 = store.read_chart(&project_id, &chart_id).unwrap();
        assert_eq!(doc2["kind"], "bar");
        assert_eq!(doc2["datasets"][0]["values"], json!([3.0, 5.0]));
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn upsert_validates_inputs() {
        let (store, dir) = temp_store();
        // missing name on create
        let r = call(&store, "chart_upsert", &json!({ "data": { "columns": ["x", "y"], "rows": [[1, 2]] } })).unwrap();
        assert_eq!(r["isError"], true);
        assert!(tool_text(&r).contains("name"));
        // bad kind
        let r = call(&store, "chart_upsert", &json!({ "name": "c", "kind": "unknown-kind", "data": { "columns": ["x", "y"], "rows": [[1, 2]] } })).unwrap();
        assert_eq!(r["isError"], true);
        assert!(tool_text(&r).contains("不支持的图表类型"));
        // unknown y field
        let r = call(&store, "chart_upsert", &json!({ "name": "c", "yField": "nope", "data": { "columns": ["x", "y"], "rows": [[1, 2]] } })).unwrap();
        assert_eq!(r["isError"], true);
        // disconnected y column -> null points allowed, but no numeric column and only one column -> error
        let r = call(&store, "chart_upsert", &json!({ "name": "c", "data": { "columns": ["x"], "rows": [[1]] } })).unwrap();
        assert_eq!(r["isError"], true);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn list_and_read_tools_work() {
        let (store, dir) = temp_store();
        let _ = call(&store, "chart_create_project", &json!({ "name": "项目A" })).unwrap();
        let list = call(&store, "chart_list_projects", &json!({})).unwrap();
        assert_eq!(list["isError"], false);
        assert!(tool_text(&list).contains("项目A"));
        let guide = call(&store, "chart_get_guide", &json!({})).unwrap();
        assert_eq!(guide["isError"], false);
        assert!(tool_text(&guide).contains("chart_upsert"));
        let _ = fs::remove_dir_all(dir);
    }
}
