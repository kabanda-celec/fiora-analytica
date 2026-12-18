import os
import tempfile
import unittest

_test_data = tempfile.TemporaryDirectory()
os.environ["STRATA_DATA_DIR"] = _test_data.name

from fastapi import HTTPException
from fastapi.testclient import TestClient

from strata.main import app, _knowledge_graph, _safe_query_ast

client = TestClient(app)


class QueryGuardTests(unittest.TestCase):
    def test_registered_select_is_allowed(self) -> None:
        statement = _safe_query_ast(
            "WITH recent AS (SELECT * FROM src_sales) SELECT * FROM recent",
            {"src_sales"},
        )

        self.assertIsNotNone(statement)

    def test_unregistered_table_is_rejected(self) -> None:
        with self.assertRaises(HTTPException) as error:
            _safe_query_ast("SELECT * FROM private_data", {"src_sales"})

        self.assertEqual(error.exception.status_code, 400)

    def test_non_select_and_file_readers_are_rejected(self) -> None:
        for sql in ("DELETE FROM src_sales", "SELECT * FROM read_parquet('x.parquet')"):
            with self.subTest(sql=sql):
                with self.assertRaises(HTTPException):
                    _safe_query_ast(sql, {"src_sales"})

    def test_graph_marks_id_matches_as_heuristics(self) -> None:
        graph = _knowledge_graph(
            [
                {
                    "id": "customers",
                    "filename": "customers.csv",
                    "table_name": "src_customers",
                    "row_count": 1,
                    "columns": [{"name": "id", "type": "BIGINT"}],
                },
                {
                    "id": "orders",
                    "filename": "orders.csv",
                    "table_name": "src_orders",
                    "row_count": 1,
                    "columns": [{"name": "customer_id", "type": "BIGINT"}],
                },
            ]
        )

        candidates = [edge for edge in graph["edges"] if edge["kind"] == "possible_foreign_key"]
        self.assertEqual(len(candidates), 1)
        self.assertEqual(candidates[0]["confidence"], "heuristic")

    def test_import_catalog_query_and_dynamic_graph(self) -> None:
        upload = client.post(
            "/api/sources",
            files={"file": ("sample.csv", b"id,amount\n1,12.5\n2,20.0\n", "text/csv")},
        )
        self.assertEqual(upload.status_code, 200, upload.text)
        source = upload.json()
        self.assertEqual(source["row_count"], 2)

        query = client.post(
            "/api/query",
            json={"sql": f"SELECT * FROM {source['table_name']} ORDER BY id"},
        )
        self.assertEqual(query.status_code, 200, query.text)
        self.assertEqual(query.json()["row_count"], 2)
        self.assertEqual(query.json()["rows"][0]["amount"], 12.5)

        graph = client.get("/api/knowledge-graph")
        self.assertEqual(graph.status_code, 200, graph.text)
        self.assertTrue(any(node["label"] == "amount" for node in graph.json()["nodes"]))

    def test_query_cannot_escape_registered_catalog(self) -> None:
        response = client.post("/api/query", json={"sql": "SELECT * FROM read_csv_auto('/etc/passwd')"})

        self.assertEqual(response.status_code, 400)


if __name__ == "__main__":
    unittest.main()
