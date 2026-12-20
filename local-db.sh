#!/bin/sh
set -eu
mkdir -p .local/mongo
mongod --dbpath "$PWD/.local/mongo" --port 27187 --bind_ip 127.0.0.1 --replSet milora --fork --logpath "$PWD/.local/mongo.log"
mongosh --quiet --port 27187 --eval 'if(!db.hello().setName) rs.initiate({_id:"milora",members:[{_id:0,host:"127.0.0.1:27187"}]}); while(!db.hello().isWritablePrimary)sleep(100)'
