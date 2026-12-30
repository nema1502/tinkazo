"""Prueba local del contrato estático, sin resolver referencias por red."""
import json
from pathlib import Path

import yaml
from jsonschema import Draft202012Validator as Schema

here = Path(__file__).parent
api = yaml.safe_load((here / '../../public/docs/openapi-v1.yaml').read_text(encoding='utf-8'))
assert api['openapi'] == '3.1.1' and api['info']['version'].startswith('1.')
components = api['components']
schemas = components['schemas']


def resolve(value):
    if isinstance(value, list):
        return [resolve(item) for item in value]
    if not isinstance(value, dict):
        return value
    if '$ref' in value:
        assert len(value) == 1 and value['$ref'].startswith('#/components/')
        target = api
        for key in value['$ref'][2:].split('/'):
            target = target[key]
        return resolve(target)
    return {key: resolve(item) for key, item in value.items()}


for schema in schemas.values():
    Schema.check_schema(resolve(schema))

# Superficie mínima que no se puede retirar en v1.
routes = {
    'games': ('get', 'prepare'), 'draws/review': ('post', 'prepare'),
    'draws': ('get', 'read'), 'draws/{id}': ('get', 'read'),
    'draws/{id}/result': ('get', 'read'), 'draws/{id}/receipt': ('get', 'receipt'),
    'verifications': ('post', 'verify'),
}
paths = resolve(api['paths'])
for route, (method, permission) in routes.items():
    assert paths['/v1/' + route][method]['security'] == [{'bearer': [permission]}]
create = paths['/v1/draws']['post']
assert create['security'] == [{'bearer': ['create']}]
assert {'Location', 'Retry-After'} <= create['responses']['202']['headers'].keys()
assert schemas['Verification']['properties']['status']['enum'] == [
    'valid', 'pending', 'not-sealed', 'not-found', 'unreachable', 'invalid']


def check_examples(content, status=None):
    validator = Schema(content['schema'], format_checker=Schema.FORMAT_CHECKER)
    examples = [item['value'] for item in content.get('examples', {}).values()]
    if 'example' in content:
        examples.append(content['example'])
    for example in examples:
        validator.validate(example)
        if status and status >= 400:
            assert example['status'] == status
            assert not validator.is_valid({**example, 'people': ['P1', 'P2']})


for path, operations in paths.items():
    for method, operation in operations.items():
        if '{id}' in path:
            assert any(p['name'] == 'id' and p['required'] for p in operation['parameters'])
        if method == 'post':
            check_examples(operation['requestBody']['content']['application/json'])
        for parameter in operation.get('parameters', []):
            check_examples(parameter)
        responses = operation['responses']
        assert {'401', '403', '429'} <= responses.keys()
        for status, response in responses.items():
            assert response['description']
            media = 'application/problem+json' if int(status) >= 400 else 'application/json'
            check_examples(response['content'][media], int(status))
            for header in response.get('headers', {}).values():
                check_examples(header)

# Los códigos de texto identifican rechazos semánticos del SDK, no del esquema.
for route in ('/v1/draws/review', '/v1/draws'):
    body = paths[route]['post']['requestBody']['content']['application/json']
    validator = Schema(body['schema'])
    for label, options, expected in json.loads((here / 'cases.json').read_text(encoding='utf-8')):
        request = {'what': 'Taller', 'people': ['P1', 'P2', 'P3'], **options}
        if route == '/v1/draws':
            request.update(campaign='taller', edition='01')
        assert validator.is_valid(request) == (expected is not False), label
print('Contrato v1, referencias, ejemplos y casos de entrada correctos')
