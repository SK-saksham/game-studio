extends Node
func _ready() -> void:
	var w := Node2D.new(); add_child(w)
	var p := Polygon2D.new(); p.polygon = PackedVector2Array([Vector2(200,200), Vector2(600,200), Vector2(600,500), Vector2(200,500)]); p.color = Color(0.2,0.6,1.0); w.add_child(p)
	var cl := CanvasLayer.new(); add_child(cl)
	var l := Label.new(); l.text = "Hello world"; l.position = Vector2(120, 120); l.add_theme_font_size_override("font_size", 48); cl.add_child(l)
	var r := ColorRect.new(); r.color = Color(1,0.3,0.3); r.size = Vector2(200,100); r.position = Vector2(800,100); cl.add_child(r)
