# Generate the low-poly HUSH cover module. Run with blender -b -t 1 --python tools/create_cover.py
import bpy
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
mat = bpy.data.materials.new('Weathered wood')
mat.diffuse_color = (0.28, 0.19, 0.11, 1)
mat.use_nodes = True
mat.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value = 0.9

def block(name, loc, scale):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.object
    o.name = name
    o.dimensions = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(mat)
    return o

# glTF export maps Blender's Z-up coordinates to Y-up. All ornament remains
# inside the 1.6 x 1.5 x 1.6 collision envelope.
block('body', (0, 0, 0.75), (1.44, 1.44, 1.36))
for z in (0.18, 1.32):
    block('rim', (0, 0, z), (1.58, 1.58, 0.12))
for x in (-0.69, 0.69):
    for y in (-0.69, 0.69):
        block('corner', (x, y, 0.75), (0.18, 0.18, 1.5))
bpy.ops.object.select_all(action='SELECT')
bpy.context.view_layer.objects.active = bpy.context.selected_objects[0]
bpy.ops.object.join()
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bpy.ops.export_scene.gltf(filepath='public/models/cover.glb', export_format='GLB', export_yup=True)
